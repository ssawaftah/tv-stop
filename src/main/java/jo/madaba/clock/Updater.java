package jo.madaba.clock;

import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class Updater {
    private static final String REPOSITORY = "ssawaftah/tv-stop";
    private static final String ASSET = "MadabaClock.apk";
    private static final long MAX_APK_BYTES = 80L * 1024 * 1024;
    private static final int ALLOW_INSTALL = 71;
    static final String FILE_NAME = "madaba-update.apk";

    private final Screen activity;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private boolean busy;
    private boolean waitingForPermission;

    Updater(Screen activity, Bundle state) {
        this.activity = activity;
        waitingForPermission = state != null && state.getBoolean("update-permission");
    }

    @JavascriptInterface
    public void check() {
        activity.runOnUiThread(() -> check(true));
    }

    void check(boolean manual) {
        if (busy || !visible()) return;
        busy = true;
        worker.execute(() -> {
            try {
                Release release = latestRelease();
                deliver(() -> {
                    if (release != null && release.version > BuildConfig.VERSION_CODE) {
                        new AlertDialog.Builder(activity)
                            .setTitle("يتوفر تحديث")
                            .setMessage("الإصدار " + release.name + " متاح للتنزيل من GitHub.")
                            .setNegativeButton("لاحقًا", null)
                            .setPositiveButton("تنزيل وتثبيت", (dialog, button) -> download(release))
                            .show();
                    } else if (manual) {
                        message("تحديث التطبيق", "أنت تستخدم أحدث إصدار متاح.");
                    }
                });
            } catch (Exception error) {
                deliver(() -> {
                    if (manual) message("تحديث التطبيق", "تعذّر التحقق من GitHub. تحقق من الاتصال وحاول مجددًا.");
                });
            }
        });
    }

    private Release latestRelease() throws Exception {
        JSONObject release = readJson("https://api.github.com/repos/" + REPOSITORY + "/releases/latest", true);
        if (release == null) return null;
        String tag = release.getString("tag_name");
        if (!tag.matches("v[1-9][0-9]{0,8}")) throw new IOException("Invalid release tag");
        int version = Integer.parseInt(tag.substring(1));
        if (version <= BuildConfig.VERSION_CODE) return null;
        String name = release.optString("name", tag);
        String expected = "https://github.com/" + REPOSITORY + "/releases/download/" + tag + "/" + ASSET;
        JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (!ASSET.equals(asset.optString("name"))) continue;
            String digest = asset.optString("digest");
            if (!expected.equals(asset.getString("browser_download_url")) || !digest.startsWith("sha256:")) {
                throw new IOException("Invalid APK metadata");
            }
            return checkedRelease(version, name, expected, digest.substring(7), asset.getLong("size"));
        }

        String taggedFiles = "https://raw.githubusercontent.com/" + REPOSITORY + "/refs/tags/" + tag + "/releases/";
        JSONObject manifest = readJson(taggedFiles + "update.json", false);
        if (manifest.getInt("versionCode") != version) throw new IOException("Manifest version mismatch");
        return checkedRelease(version, name, taggedFiles + ASSET, manifest.getString("sha256"), manifest.getLong("size"));
    }

    private static Release checkedRelease(int version, String name, String url, String digest, long size) throws IOException {
        if (!digest.matches("[a-fA-F0-9]{64}") || size <= 0 || size > MAX_APK_BYTES) {
            throw new IOException("Invalid APK metadata");
        }
        return new Release(version, name, url, digest, size);
    }

    private static JSONObject readJson(String url, boolean allowMissing) throws Exception {
        HttpURLConnection connection = connect(new URL(url));
        try {
            int status = connection.getResponseCode();
            if (status == 404 && allowMissing) return null;
            if (status != 200) throw new IOException("Update request failed: " + status);
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream source = connection.getInputStream()) {
                byte[] bytes = new byte[8192];
                int count;
                while ((count = source.read(bytes)) != -1) {
                    if (body.size() + count > 2 * 1024 * 1024) throw new IOException("Oversized response");
                    body.write(bytes, 0, count);
                }
            }
            return new JSONObject(body.toString("UTF-8"));
        } finally {
            connection.disconnect();
        }
    }

    private void download(Release release) {
        if (busy || !visible()) return;
        busy = true;
        AlertDialog progress = new AlertDialog.Builder(activity)
            .setTitle("جارٍ تنزيل التحديث")
            .setMessage("سيظهر مثبّت Android بعد التحقق من الملف.")
            .setCancelable(false)
            .show();
        worker.execute(() -> {
            File partial = new File(activity.getCacheDir(), ".madaba-update-part.apk");
            File ready = new File(activity.getCacheDir(), FILE_NAME);
            try {
                downloadApk(release, partial);
                validateApk(partial, release.version);
                if (!partial.renameTo(ready)) throw new IOException("Cannot save APK");
                deliver(() -> {
                    progress.dismiss();
                    install();
                });
            } catch (Exception error) {
                deliver(() -> {
                    progress.dismiss();
                    message("تحديث التطبيق", "لم يتم تنزيل تحديث صالح. تحقق من الاتصال وحاول مجددًا.");
                });
            } finally {
                partial.delete();
            }
        });
    }

    private void downloadApk(Release release, File partial) throws Exception {
        URL url = new URL(release.url);
        for (int redirects = 0; redirects < 5; redirects++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) ||
                !(host.equals("github.com") || host.equals("release-assets.githubusercontent.com") ||
                  host.equals("objects.githubusercontent.com") || host.equals("raw.githubusercontent.com"))) {
                throw new IOException("Unexpected download host");
            }
            HttpURLConnection connection = connect(url);
            try {
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IOException("Missing redirect");
                    url = new URL(url, location);
                    continue;
                }
                if (status != 200) throw new IOException("Download failed: " + status);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (InputStream source = connection.getInputStream(); FileOutputStream destination = new FileOutputStream(partial)) {
                    byte[] buffer = new byte[32768];
                    long length = 0;
                    int count;
                    while ((count = source.read(buffer)) != -1) {
                        length += count;
                        if (length > release.size || Thread.currentThread().isInterrupted()) throw new IOException("Download interrupted");
                        digest.update(buffer, 0, count);
                        destination.write(buffer, 0, count);
                    }
                    if (length != release.size || !release.digest.equalsIgnoreCase(hex(digest.digest()))) {
                        throw new IOException("APK checksum mismatch");
                    }
                }
                return;
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    @SuppressWarnings("deprecation")
    private void validateApk(File apk, int version) throws Exception {
        PackageManager manager = activity.getPackageManager();
        String packageName = activity.getPackageName();
        PackageInfo installed = manager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES);
        PackageInfo incoming = manager.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
        if (incoming == null || !packageName.equals(incoming.packageName) || incoming.versionCode != version ||
            installed.signatures == null || incoming.signatures == null ||
            !Arrays.equals(installed.signatures, incoming.signatures)) {
            throw new IOException("Package, version or signature mismatch");
        }
    }

    private void install() {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
                waitingForPermission = true;
                activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())), ALLOW_INSTALL);
                return;
            }
            Uri uri = UpdateFileProvider.uri(activity);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.setClipData(ClipData.newRawUri(ASSET, uri));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(intent);
        } catch (Exception unavailable) {
            waitingForPermission = false;
            message("تحديث التطبيق", "تعذّر فتح مثبّت Android على هذا التلفاز.");
        }
    }

    void onActivityResult(int request) {
        if (request != ALLOW_INSTALL || !waitingForPermission) return;
        waitingForPermission = false;
        if (Build.VERSION.SDK_INT >= 26 && activity.getPackageManager().canRequestPackageInstalls() &&
            new File(activity.getCacheDir(), FILE_NAME).isFile()) {
            install();
        } else {
            message("تحديث التطبيق", "يلزم السماح لساعة مادبا بتثبيت التحديث من إعدادات Android.");
        }
    }

    void saveState(Bundle state) {
        state.putBoolean("update-permission", waitingForPermission);
    }

    void destroy() {
        worker.shutdownNow();
    }

    private boolean visible() {
        return !activity.isFinishing() && !activity.isDestroyed();
    }

    private void deliver(Runnable action) {
        activity.runOnUiThread(() -> {
            busy = false;
            if (visible()) action.run();
        });
    }

    private void message(String title, String content) {
        new AlertDialog.Builder(activity).setTitle(title).setMessage(content)
            .setPositiveButton("حسنًا", null).show();
    }

    private static HttpURLConnection connect(URL url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(20000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("User-Agent", "MadabaClock-Android");
        return connection;
    }

    private static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            result.append(Character.forDigit((value & 0xf0) >> 4, 16));
            result.append(Character.forDigit(value & 0x0f, 16));
        }
        return result.toString();
    }

    private static final class Release {
        final int version;
        final String name;
        final String url;
        final String digest;
        final long size;

        Release(int version, String name, String url, String digest, long size) {
            this.version = version;
            this.name = name;
            this.url = url;
            this.digest = digest;
            this.size = size;
        }
    }
}
