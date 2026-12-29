package __PACKAGE__;

import android.app.*;
import android.content.Intent;
import android.os.IBinder;

public final class EmbeddedService extends Service {
    @Override public void onCreate() {
        super.onCreate();
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("embedded", "App session", NotificationManager.IMPORTANCE_LOW));
        Notification notice = new Notification.Builder(this, "embedded").setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(getApplicationInfo().loadLabel(getPackageManager())).setContentText("App is running").build();
        startForeground(1, notice);
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        try { EmbeddedServer.start(name -> getAssets().open(name)); }
        catch (java.io.IOException e) { stopSelf(); }
        return START_NOT_STICKY;
    }
    @Override public void onTaskRemoved(Intent rootIntent) { stopSelf(); }
    @Override public void onDestroy() { EmbeddedServer.stop(); super.onDestroy(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
