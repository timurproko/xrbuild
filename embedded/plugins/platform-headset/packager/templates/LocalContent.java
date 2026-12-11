package app.template;

import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;
import java.util.concurrent.*;

/** App-owned static transport. No author filesystem, source archive or control endpoint is exposed. */
public final class LocalContent implements AutoCloseable {
 public interface Assets { InputStream open(String name) throws IOException; }
 private final Assets assets;
 private final Set<String> files;
 private final ServerSocket listener;
 private final String namespace = UUID.randomUUID().toString();
 // The port alone is not an origin identity: a fresh hostname also isolates browser storage/permissions.
 private final String hostname = "app-"+namespace.replace("-","")+".localhost";
 private final ExecutorService workers;
 private final Set<Socket> clients=ConcurrentHashMap.newKeySet();
 private volatile boolean closed;
 private volatile long lastRequest = System.nanoTime();
 public LocalContent(Assets assets, Set<String> files) throws IOException {
  this.assets = assets;
  this.files = new HashSet<>(files);
  listener = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
  workers = new ThreadPoolExecutor(2, 4, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(16), r -> { Thread t = new Thread(r,"app-content-request"); t.setDaemon(true); return t; }, new ThreadPoolExecutor.AbortPolicy());
  Thread accept = new Thread(() -> {
   while (!closed) try {
    Socket socket = listener.accept();if(closed){socket.close();break;}clients.add(socket);if(closed){clients.remove(socket);socket.close();break;}
    try { workers.execute(() -> serve(socket)); } catch (RejectedExecutionException e) { clients.remove(socket);socket.close(); }
   } catch (IOException e) { if (!closed) close(); }
  },"app-content-listener");
  accept.setDaemon(true); accept.start();
 }
 public String url() { return "http://"+hostname+":"+listener.getLocalPort()+"/"+namespace+"/app/index.html"; }
 public boolean idle(long milliseconds) { return TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-lastRequest)>milliseconds; }
 @Override public void close() { closed=true; try { listener.close(); } catch(IOException ignored) {} for(Socket client:clients)try {client.close();}catch(IOException ignored){} clients.clear();workers.shutdownNow(); }
 private static String line(InputStream in, int[] remaining) throws IOException {
  ByteArrayOutputStream bytes=new ByteArrayOutputStream();
  while (--remaining[0]>=0) {
   int c=in.read(); if(c<0)throw new IOException("Truncated request");
   if(c=='\n') { byte[] b=bytes.toByteArray(); if(b.length==0||b[b.length-1]!='\r')throw new IOException("Invalid line"); return new String(b,0,b.length-1,StandardCharsets.US_ASCII); }
   if(c<32&&c!='\r'||c>126||bytes.size()>2048)throw new IOException("Invalid request"); bytes.write(c);
  }
  throw new IOException("Request too large");
 }
 private static String decode(String path) throws Exception {
  ByteArrayOutputStream bytes=new ByteArrayOutputStream();
  for(int i=0;i<path.length();i++) {
   char c=path.charAt(i);
   if(c=='%') { if(i+2>=path.length())throw new IOException(); int n=Integer.parseInt(path.substring(i+1,i+3),16); if(n=='/'||n=='\\'||n=='%')throw new IOException(); bytes.write(n);i+=2; }
   else { if(c>127)throw new IOException(); bytes.write(c); }
  }
  String decoded=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
  if(decoded.indexOf('\\')>=0||decoded.indexOf('\0')>=0)throw new IOException();
  for(String segment:decoded.split("/",-1))if(segment.equals(".")||segment.equals(".."))throw new IOException();
  return decoded;
 }
 private void serve(Socket socket) {
  try(Socket client=socket) {
   client.setSoTimeout(5000); InputStream in=new BufferedInputStream(client.getInputStream()); OutputStream out=client.getOutputStream(); int[] remaining={8192};
   String[] request=line(in,remaining).split(" ",-1);
   if(request.length!=3||!request[2].matches("HTTP/1\\.[01]")) { reply(out,400,new byte[0],false,null,null);return; }
   Map<String,String> headers=new HashMap<>();
   for(String l;!(l=line(in,remaining)).isEmpty();) { int colon=l.indexOf(':'); if(colon<1)throw new IOException("Invalid header"); String key=l.substring(0,colon).toLowerCase(Locale.ROOT); if(headers.put(key,l.substring(colon+1).trim())!=null)throw new IOException("Duplicate header"); }
   boolean head=request[0].equals("HEAD");
   if(!head&&!request[0].equals("GET")) { reply(out,405,new byte[0],false,null,null);return; }
   if(!(hostname+":"+listener.getLocalPort()).equals(headers.get("host"))||headers.containsKey("transfer-encoding")||headers.containsKey("content-length")&&!"0".equals(headers.get("content-length"))) { reply(out,400,new byte[0],head,null,null);return; }
   if("cross-site".equals(headers.get("sec-fetch-site"))) { reply(out,403,new byte[0],head,null,null);return; }
   String raw=request[1].split("\\?",2)[0], prefix="/"+namespace+"/app/", decoded;
   try { decoded=decode(raw); } catch(Exception e) { reply(out,400,new byte[0],head,null,null);return; }
   if(!decoded.startsWith(prefix)||!files.contains(decoded.substring(prefix.length()))) { reply(out,404,new byte[0],head,null,null);return; }
   String name=decoded.substring(prefix.length()); byte[] data;
   try(InputStream asset=assets.open("app/"+name)) {
    ByteArrayOutputStream body=new ByteArrayOutputStream(); byte[] buffer=new byte[16384];int n;
    while((n=asset.read(buffer))!=-1) { if(body.size()+n>64*1024*1024)throw new IOException("Asset exceeds bound");body.write(buffer,0,n); }
    data=body.toByteArray();
   }
   lastRequest=System.nanoTime(); String range=headers.get("range");
   if(range!=null) {
    try {
     if(!range.matches("bytes=[0-9]+-[0-9]*"))throw new IOException();
     String[] bounds=range.substring(6).split("-",-1); long first=Long.parseLong(bounds[0]),last=bounds[1].isEmpty()?data.length-1:Long.parseLong(bounds[1]);
     if(first>last||first>=data.length||last>=data.length)throw new IOException();
     reply(out,206,Arrays.copyOfRange(data,(int)first,(int)last+1),head,mime(name),"bytes "+first+"-"+last+"/"+data.length);return;
    } catch(Exception e) { reply(out,416,new byte[0],head,null,"bytes */"+data.length);return; }
   }
   reply(out,200,data,head,mime(name),null);
  } catch(IOException ignored) { /* Bounded malformed/disconnected requests have no authority or state mutation. */ }
  finally {clients.remove(socket);}
 }
 private static void reply(OutputStream out,int code,byte[] data,boolean head,String mime,String range) throws IOException {
  String reason=code==200?"OK":code==206?"Partial Content":code==404?"Not Found":code==403?"Forbidden":code==405?"Method Not Allowed":code==416?"Range Not Satisfiable":"Bad Request";
  String h="HTTP/1.1 "+code+" "+reason+"\r\nConnection: close\r\nContent-Length: "+data.length+"\r\nContent-Type: "+(mime==null?"text/plain":mime)+"\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n"+(range==null?"":"Content-Range: "+range+"\r\n")+"\r\n";
  out.write(h.getBytes(StandardCharsets.US_ASCII));if(!head)out.write(data);out.flush();
 }
 private static String mime(String name) {
  String ext=name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
  switch(ext) {
   case "html":return "text/html; charset=utf-8";case "js":case "mjs":return "text/javascript";case "css":return "text/css";
   case "json":case "gltf":return "application/json";case "wasm":return "application/wasm";case "png":return "image/png";
   case "jpg":case "jpeg":return "image/jpeg";case "svg":return "image/svg+xml";case "webp":return "image/webp";case "woff2":return "font/woff2";
   case "glb":return "model/gltf-binary";case "mp4":return "video/mp4";case "mp3":return "audio/mpeg";default:return "application/octet-stream";
  }
 }
}
