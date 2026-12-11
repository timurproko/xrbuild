package app.template;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
public final class LocalContentCheck {
 static void check(boolean value) { if(!value)throw new AssertionError(); }
 public static void main(String[] args) throws Exception {
  Map<String,byte[]> assets=new HashMap<>();assets.put("app/index.html","<html>bundled-marker</html>".getBytes());assets.put("app/a.js","export default 1;".getBytes());assets.put("app/data.wasm",new byte[]{0,97,115,109});
  LocalContent source=new LocalContent(name->{check(assets.containsKey(name));return new ByteArrayInputStream(assets.get(name));},new HashSet<>(Arrays.asList("index.html","a.js","data.wasm")));
  HttpClient client=HttpClient.newHttpClient();String url=source.url(),base=url.substring(0,url.lastIndexOf('/')+1);URI uri=URI.create(url);
  HttpResponse<byte[]> page=client.send(HttpRequest.newBuilder(uri).build(),HttpResponse.BodyHandlers.ofByteArray());check(page.statusCode()==200&&Arrays.equals(page.body(),assets.get("app/index.html")));
  HttpResponse<String> js=client.send(HttpRequest.newBuilder(URI.create(base+"a.js")).build(),HttpResponse.BodyHandlers.ofString());check(js.statusCode()==200&&js.headers().firstValue("content-type").get().equals("text/javascript"));
  for(String tail:Arrays.asList("missing.js","source/app.json","../source/app.json","%2e%2e/source/app.json","%252e%252e/source/app.json","%2fsource")) {
   int status=client.send(HttpRequest.newBuilder(URI.create(base+tail)).build(),HttpResponse.BodyHandlers.ofString()).statusCode();check(status==400||status==404);
  }
  check(client.send(HttpRequest.newBuilder(uri).POST(HttpRequest.BodyPublishers.noBody()).build(),HttpResponse.BodyHandlers.ofString()).statusCode()==405);
  HttpResponse<byte[]> head=client.send(HttpRequest.newBuilder(uri).method("HEAD",HttpRequest.BodyPublishers.noBody()).build(),HttpResponse.BodyHandlers.ofByteArray());check(head.statusCode()==200&&head.body().length==0);
  HttpResponse<String> range=client.send(HttpRequest.newBuilder(uri).header("Range","bytes=0-5").build(),HttpResponse.BodyHandlers.ofString());check(range.statusCode()==206&&range.body().equals("<html>"));
  try(Socket bad=new Socket("127.0.0.1",uri.getPort())) {bad.getOutputStream().write(("GET "+uri.getPath()+" HTTP/1.1\r\nHost: foreign.test\r\n\r\n").getBytes(StandardCharsets.US_ASCII));check(new BufferedReader(new InputStreamReader(bad.getInputStream())).readLine().contains("400"));}
  Thread.sleep(5);check(source.idle(1));source.close();
  try(Socket stopped=new Socket("127.0.0.1",uri.getPort())) {throw new AssertionError("listener stayed alive");}catch(ConnectException expected){}
  try(LocalContent replacement=new LocalContent(name->new ByteArrayInputStream(new byte[0]),Collections.emptySet())) {check(!replacement.url().equals(url));}
  System.out.println("transport checks passed");
 }
}
