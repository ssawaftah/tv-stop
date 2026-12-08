package jo.madaba.clock;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;

public class Screen extends Activity {
    private WebView dashboard;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        dashboard = Dashboard.create(this, false);
        setContentView(dashboard);
        dashboard.requestFocus();
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onBackPressed() {
        dashboard.evaluateJavascript("Boolean(window.dismissTvPanel && window.dismissTvPanel())", result -> {
            if (!"true".equals(result) && !isFinishing()) finish();
        });
    }

    @Override
    protected void onPause() {
        dashboard.evaluateJavascript("var a = document.getElementById('audio'); if (a) a.pause()", null);
        dashboard.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        dashboard.onResume();
    }

    @Override
    protected void onDestroy() {
        setContentView(new View(this));
        dashboard.destroy();
        super.onDestroy();
    }
}
