package __PACKAGE__;

import android.content.Intent;
import android.net.Uri;
import android.util.Log;
import android.widget.Toast;
import com.meta.androidbrowserhelper.trusted.TwaLauncher;

public final class EmbeddedLauncher extends com.meta.androidbrowserhelper.trusted.LauncherActivity {
    private boolean started;
    @Override protected void launchTwa() {
        try {
            EmbeddedServer.start(name -> getAssets().open(name));
            started = true;
            startForegroundService(new Intent(this, EmbeddedService.class));
            super.launchTwa();
        } catch (Exception e) {
            Log.e("EmbeddedLauncher", "Could not start the embedded app", e);
            if (started) EmbeddedServer.stop();
            Toast.makeText(this, "Could not start the embedded app.", Toast.LENGTH_LONG).show();
            finish();
        }
    }
    @Override protected void onDestroy() {
        if (started && isFinishing()) {
            stopService(new Intent(this, EmbeddedService.class));
            EmbeddedServer.stop();
        }
        super.onDestroy();
    }
    @Override protected Uri getLaunchingUrl() { return Uri.parse("http://localhost:__PORT__/?app-xr=enter"); }
    @Override protected TwaLauncher.FallbackStrategy getFallbackStrategy() {
        return (context, builder, provider, done) -> { stopService(new Intent(this, EmbeddedService.class)); Toast.makeText(this, "Could not open the embedded app.", Toast.LENGTH_LONG).show(); finish(); };
    }
}
