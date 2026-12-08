package jo.madaba.clock;

import android.service.dreams.DreamService;

public class Saver extends DreamService {
    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setFullscreen(true);
        setInteractive(false);
        setContentView(Dashboard.create(this, true));
    }
}
