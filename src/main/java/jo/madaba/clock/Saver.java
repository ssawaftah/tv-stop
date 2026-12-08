package jo.madaba.clock;

import android.service.dreams.DreamService;
import android.webkit.WebView;

public class Saver extends DreamService {
    private WebView dashboard;

    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setFullscreen(true);
        setInteractive(false);
        dashboard = Dashboard.create(this, true, null);
        setContentView(dashboard);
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
