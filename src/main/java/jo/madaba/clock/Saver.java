package jo.madaba.clock;

import android.service.dreams.DreamService;
import android.view.KeyEvent;
import android.webkit.WebView;

public class Saver extends DreamService {
    private WebView dashboard;

    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setFullscreen(true);
        setInteractive(true);
        dashboard = Dashboard.create(this, true, null);
        setContentView(dashboard);
        dashboard.requestFocus();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() != KeyEvent.KEYCODE_BACK || dashboard == null) {
            return super.dispatchKeyEvent(event);
        }
        if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) {
            dashboard.evaluateJavascript("Boolean(window.dismissTvPanel && window.dismissTvPanel())", result -> {
                if (dashboard != null && !"true".equals(result)) finish();
            });
        }
        return true;
    }

    @Override
    public void onDetachedFromWindow() {
        super.onDetachedFromWindow();
        if (dashboard != null) {
            dashboard.destroy();
            dashboard = null;
        }
    }
}
