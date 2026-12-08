package jo.madaba.clock;

import android.content.Context;
import android.webkit.WebView;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;

final class Dashboard {
    static WebView create(Context context, boolean dream) {
        WebView view = new WebView(context);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        StringBuilder html = new StringBuilder();
        try (BufferedReader input = new BufferedReader(new InputStreamReader(
                context.getAssets().open("screen.html"), "UTF-8"))) {
            String line;
            while ((line = input.readLine()) != null) {
                html.append(line).append('\n');
            }
        } catch (IOException error) {
            throw new IllegalStateException("Missing dashboard", error);
        }
        String page = html.toString().replace("location.hash==='#dream'", String.valueOf(dream));
        view.loadDataWithBaseURL("https://madaba.invalid/", page, "text/html", "UTF-8", null);
        return view;
    }
}
