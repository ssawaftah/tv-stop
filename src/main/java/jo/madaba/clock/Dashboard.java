package jo.madaba.clock;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;

final class Dashboard {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PAGE = "https://" + HOST + "/index.html?tv=1";

    private Dashboard() {}

    private static boolean isVideoEmbed(Uri uri) {
        String path = uri.getPath();
        return "https".equals(uri.getScheme()) && "www.youtube-nocookie.com".equals(uri.getHost())
            && path != null && path.matches("/embed/[A-Za-z0-9_-]{11}");
    }

    static WebView create(Context context, boolean dream, Updater updater) {
        WebView view = new WebView(context);
        view.setBackgroundColor(0xff102932);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView webView, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return null;
                String path = uri.getPath();
                if (path == null || !path.matches("/(index\\.html|web/[a-z]+\\.(css|js|json)|assets/backgrounds/IMG_[0-9]+\\.jpeg)")) {
                    return new WebResourceResponse("text/plain", "UTF-8", null);
                }
                try {
                    InputStream asset = context.getAssets().open(path.substring(1));
                    if (path.endsWith(".jpeg")) return new WebResourceResponse("image/jpeg", null, asset);
                    String type = path.endsWith(".css") ? "text/css"
                        : path.endsWith(".js") ? "application/javascript"
                        : path.endsWith(".json") ? "application/json" : "text/html";
                    return new WebResourceResponse(type, "UTF-8", asset);
                } catch (IOException missing) {
                    return new WebResourceResponse("text/plain", "UTF-8", null);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (!request.isForMainFrame()) return !isVideoEmbed(target);
                checkUpdate(target);
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, String url) {
                Uri target = Uri.parse(url);
                checkUpdate(target);
                return !isVideoEmbed(target);
            }

            private void checkUpdate(Uri target) {
                if (updater != null && "https".equals(target.getScheme()) &&
                    HOST.equals(target.getHost()) && "/check-update".equals(target.getPath())) {
                    updater.check(true);
                }
            }
        });
        view.loadUrl(PAGE + (dream ? "&dream=1" : ""));
        return view;
    }
}
