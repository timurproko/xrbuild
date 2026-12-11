package app.template;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
public final class LocalContentCheck {
 static void check(boolean value) { if(!value)throw new AssertionError(); }
 static final class Reply {int code;String headers;byte[] body;Reply(int c,String h,byte[] b){code=c;headers=h;body=b;}}
 // Connect directly to loopback; the browser (not the JVM resolver) implements special .localhost resolution.
 static Reply request(URI uri,String method,String path,String extra) throws Exception {
  try(Socket client=new Socket("127.0.0.1",uri.getPort())) {
   client.setSoTimeout(2000);client.getOutputStream().write((method+" "+path+" HTTP/1.1\r\nHost: "+uri.getHost()+":"+uri.getPort()+"\r\n"+extra+"\r\n").getBytes(StandardCharsets.US_ASCII));
   ByteArrayOutputStream bytes=new ByteArrayOutputStream();client.getInputStream().transferTo(bytes);byte[] all=bytes.toByteArray();String text=new String(all,StandardCharsets.ISO_8859_1);int end=text.indexOf("\r\n\r\n");return new Reply(Integer.parseInt(text.split(" ")[1]),text.substring(0,end),Arrays.copyOfRange(all,end+4,all.length));
  }
 }
 public static void main(String[] args) throws Exception {
  Map<String,byte[]> assets=new HashMap<>();assets.put("app/index.html","<html>bundled-marker</html>".getBytes());assets.put("app/a.js","export default 1;".getBytes());assets.put("app/data.wasm",new byte[]{0,97,115,109});
  LocalContent source=new LocalContent(name->{check(assets.containsKey(name));return new ByteArrayInputStream(assets.get(name));},new HashSet<>(Arrays.asList("index.html","a.js","data.wasm")));
  URI uri=URI.create(source.url());String base=uri.getRawPath().substring(0,uri.getRawPath().lastIndexOf('/')+1);check(uri.getHost().matches("app-[a-f0-9]{32}\\.localhost"));
  Reply page=request(uri,"GET",uri.getRawPath(),"");check(page.code==200&&Arrays.equals(page.body,assets.get("app/index.html")));
  Reply js=request(uri,"GET",base+"a.js","");check(js.code==200&&js.headers.contains("Content-Type: text/javascript"));
  for(String tail:Arrays.asList("missing.js","source/app.json","../source/app.json","%2e%2e/source/app.json","%252e%252e/source/app.json","%2fsource")) {int status=request(uri,"GET",base+tail,"").code;check(status==400||status==404);}
  check(request(uri,"POST",uri.getRawPath(),"").code==405);
  Reply head=request(uri,"HEAD",uri.getRawPath(),"");check(head.code==200&&head.body.length==0);
  Reply range=request(uri,"GET",uri.getRawPath(),"Range: bytes=0-5\r\n");check(range.code==206&&new String(range.body).equals("<html>"));
  try(Socket bad=new Socket("127.0.0.1",uri.getPort())) {bad.getOutputStream().write(("GET "+uri.getRawPath()+" HTTP/1.1\r\nHost: foreign.test\r\n\r\n").getBytes(StandardCharsets.US_ASCII));check(new BufferedReader(new InputStreamReader(bad.getInputStream())).readLine().contains("400"));}
  Thread.sleep(5);check(source.idle(1));List<Socket> idleClients=new ArrayList<>();for(int i=0;i<6;i++)idleClients.add(new Socket("127.0.0.1",uri.getPort()));Thread.sleep(100);source.close();
  for(Socket idleClient:idleClients)try(Socket ignored=idleClient){idleClient.setSoTimeout(1500);check(idleClient.getInputStream().read()==-1);}catch(SocketException closed){}
  try(Socket stopped=new Socket("127.0.0.1",uri.getPort())) {throw new AssertionError("listener stayed alive");}catch(ConnectException expected){}
  try(LocalContent replacement=new LocalContent(name->new ByteArrayInputStream(new byte[0]),Collections.emptySet())) {check(!URI.create(replacement.url()).getHost().equals(uri.getHost()));}
  System.out.println("transport checks passed");
 }
}
