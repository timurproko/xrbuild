package app.template;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import org.json.*;
import java.io.*;
import java.util.*;

/** Keeps the bundled content alive across browser foreground handoff; no exported service or HTTP controls. */
public final class LocalService extends Service {
 private static LocalContent server;
 private final Handler timer=new Handler(Looper.getMainLooper());
 public static synchronized String ready(Activity activity) throws Exception {
  if(server==null) {
   Set<String> files=new HashSet<>();
   try(InputStream in=activity.getAssets().open("app-assets.json")) {
    ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buffer=new byte[4096];int n;
    while((n=in.read(buffer))!=-1) { if(bytes.size()+n>4*1024*1024)throw new IOException("Asset index too large");bytes.write(buffer,0,n); }
    JSONArray index=new JSONArray(bytes.toString("UTF-8"));for(int i=0;i<index.length();i++)files.add(index.getString(i));
   }
   server=new LocalContent(name -> activity.getApplicationContext().getAssets().open(name),files);
  }
  Intent intent=new Intent(activity,LocalService.class);
  try { if(Build.VERSION.SDK_INT>=26)activity.startForegroundService(intent);else activity.startService(intent); }
  catch(Exception e) { server.close();server=null;throw e; }
  return server.url();
 }
 private static synchronized void shutdown() { if(server!=null)server.close();server=null; }
 @Override public int onStartCommand(Intent intent,int flags,int id) {
  if(intent!=null&&"stop".equals(intent.getAction())) { shutdown();stopSelf();return START_NOT_STICKY; }
  if(server==null) { stopSelf();return START_NOT_STICKY; }
  NotificationManager manager=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
  if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(new NotificationChannel("app-local-content","Local app content",NotificationManager.IMPORTANCE_LOW));
  PendingIntent stop=PendingIntent.getService(this,0,new Intent(this,LocalService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification.Builder builder=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,"app-local-content"):new Notification.Builder(this);
  Notification notice=builder.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("App content is running").setContentText("Local content stays available while this app is open. Stop closes it.").setOngoing(true).addAction(android.R.drawable.ic_menu_close_clear_cancel,"Stop",stop).build();
  if(Build.VERSION.SDK_INT>=34)startForeground(1,notice,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);else startForeground(1,notice);
  timer.removeCallbacksAndMessages(null);timer.postDelayed(new Runnable() { public void run() { if(server==null||server.idle(15*60*1000)) { shutdown();stopSelf(); } else timer.postDelayed(this,30000); } },30000);
  return START_NOT_STICKY;
 }
 @Override public void onTaskRemoved(Intent root) { shutdown();stopSelf(); }
 @Override public void onDestroy() { timer.removeCallbacksAndMessages(null);shutdown();super.onDestroy(); }
 @Override public IBinder onBind(Intent intent) { return null; }
}
