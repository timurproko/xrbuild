package app.template;
import java.net.*;
import java.net.http.*;
import java.lang.reflect.*;
public final class LocalServiceCheck {
 static void check(boolean value){if(!value)throw new AssertionError();}
 static boolean available(String url)throws Exception{return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(url)).build(),HttpResponse.BodyHandlers.ofString()).body().equals("bundle");}
 public static void main(String[] args)throws Exception {
  android.app.Activity activity=new android.app.Activity();LocalService service=new LocalService();String url=LocalService.ready(activity);
  check(available(url));service.onStartCommand(null,0,1);check(service.foreground&&!service.stopped);
  // Activity pause is deliberately not a lifetime event. A subsequent load/resume still uses the same server.
  check(url.equals(LocalService.ready(activity))&&available(url));
  android.os.Handler.pending.run();check(!service.stopped&&available(url));
  service.onStartCommand(new android.content.Intent(activity,LocalService.class).setAction("stop"),0,1);check(service.stopped);
  String second=LocalService.ready(activity);check(!second.equals(url)&&available(second));LocalService removed=new LocalService();removed.onTaskRemoved(null);check(removed.stopped);
  LocalService expiry=new LocalService();LocalService.ready(activity);expiry.onStartCommand(null,0,1);
  Field current=LocalService.class.getDeclaredField("server");current.setAccessible(true);Object server=current.get(null);Field last=LocalContent.class.getDeclaredField("lastRequest");last.setAccessible(true);last.setLong(server,System.nanoTime()-java.util.concurrent.TimeUnit.MINUTES.toNanos(16));
  android.os.Handler.pending.run();check(expiry.stopped&&current.get(null)==null);expiry.onDestroy();
  System.out.println("lifecycle checks passed");
 }
}
