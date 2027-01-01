package __PACKAGE__;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.*;

final class EmbeddedServer {
    private static ServerSocket socket;
    private static ExecutorService clients;
    private static final int PORT = __PORT__;
    interface Assets { InputStream open(String name) throws IOException; }
    static synchronized void start(Assets assets) throws IOException {
        if (socket != null && !socket.isClosed()) return;
        ServerSocket server = new ServerSocket();
        server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT));
        socket = server;
        ThreadPoolExecutor pool = new ThreadPoolExecutor(8, 8, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(32));
        pool.allowCoreThreadTimeOut(true);
        clients = pool;
        Thread thread = new Thread(() -> {
            while (!server.isClosed()) {
                try {
                    Socket client = server.accept();
                    try { pool.execute(() -> serve(client, assets)); }
                    catch (RejectedExecutionException e) { client.close(); }
                } catch (IOException e) { if (!server.isClosed()) stop(); }
            }
        }, "embedded-accept");
        thread.start();
    }
    static synchronized void stop() {
        // Who stopped it, with its callers: Android writes System.err to logcat, so a report of a server gone quiet shows why.
        try { if (socket != null) { new Throwable("EmbeddedServer: Server stopped").printStackTrace(); socket.close(); } } catch (IOException ignored) { }
        socket = null;
        if (clients != null) clients.shutdownNow();
        clients = null;
    }
    private static void serve(Socket client, Assets assets) {
        try (Socket c = client) {
            c.setSoTimeout(5000);
            InputStream in = c.getInputStream(); OutputStream out = c.getOutputStream();
            String request = line(in); if (request == null) return;
            String[] parts = request.split(" ", -1);
            if (parts.length != 3 || !parts[2].matches("HTTP/1\\.[01]")) { reply(out, 405, "Method Not Allowed", "text/plain", new byte[0], false, null); return; }
            String host = null, range = null; int total = 0;
            for (;;) {
                String header = line(in); if (header == null) return;
                total += header.length(); if (total > 16384) return;
                if (header.isEmpty()) break;
                int colon = header.indexOf(':'); if (colon < 1) return;
                String name = header.substring(0, colon).trim().toLowerCase(Locale.ROOT), value = header.substring(colon + 1).trim();
                if (name.equals("host")) { if (host != null) return; host = value; }
                if (name.equals("range")) { if (range != null) return; range = value; }
            }
            if (!("localhost:" + PORT).equalsIgnoreCase(host)) { reply(out, 403, "Forbidden", "text/plain", new byte[0], false, null); return; }
            if (!(parts[0].equals("GET") || parts[0].equals("HEAD"))) { reply(out, 405, "Method Not Allowed", "text/plain", new byte[0], false, null); return; }
            String raw = parts[1].split("\\?", 2)[0];
            if (!raw.startsWith("/") || raw.startsWith("//") || raw.contains("\\")) { reply(out, 400, "Bad Request", "text/plain", new byte[0], false, null); return; }
            String path;
            try { path = URLDecoder.decode(raw.replace("+", "%2B"), "UTF-8"); }
            catch (IllegalArgumentException e) { reply(out, 400, "Bad Request", "text/plain", new byte[0], false, null); return; }
            if (path.indexOf('\\') >= 0 || path.indexOf('\0') >= 0 || path.contains("%") || path.contains("//")) { reply(out, 400, "Bad Request", "text/plain", new byte[0], false, null); return; }
            for (String segment : path.split("/", -1)) if (segment.equals(".") || segment.equals("..")) { reply(out, 403, "Forbidden", "text/plain", new byte[0], false, null); return; }
            String asset = path.equals("/.well-known/assetlinks.json") ? "assetlinks.json" : "app/" + (path.equals("/") ? "index.html" : path.substring(1));
            int length;
            try (InputStream source = assets.open(asset)) {
                byte[] buffer = new byte[16384]; int n; long size = 0;
                while ((n = source.read(buffer)) != -1) { size += n; if (size > 268435456L) throw new IOException(); }
                length = (int) size;
            } catch (IOException e) { reply(out, 404, "Not Found", "text/plain", new byte[0], false, null); return; }
            int start = 0, end = length - 1; String extra = null; int code = 200;
            if (range != null) {
                try {
                    if (!range.matches("bytes=\\d*-\\d*") || range.equals("bytes=-")) throw new IllegalArgumentException();
                    String[] bounds = range.substring(6).split("-", -1);
                    if (bounds[0].isEmpty()) { long suffix = Long.parseLong(bounds[1]); if (suffix <= 0) throw new IllegalArgumentException(); start = (int)Math.max(0, length - suffix); }
                    else { long first = Long.parseLong(bounds[0]); if (first >= length) throw new IllegalArgumentException(); start = (int)first; }
                    if (!bounds[1].isEmpty() && !bounds[0].isEmpty()) end = (int)Math.min(length - 1L, Long.parseLong(bounds[1]));
                    if (end < start) throw new IllegalArgumentException();
                    extra = "Content-Range: bytes " + start + "-" + end + "/" + length + "\r\n"; code = 206;
                } catch (IllegalArgumentException e) { reply(out, 416, "Range Not Satisfiable", "text/plain", new byte[0], false, "Content-Range: bytes */" + length + "\r\n"); return; }
            }
            int remaining = end - start + 1;
            headers(out, code, code == 206 ? "Partial Content" : "OK", mime(asset), remaining, extra);
            if (!parts[0].equals("HEAD")) try (InputStream source = assets.open(asset)) {
                int skipped = 0; byte[] buffer = new byte[16384];
                while (skipped < start) { int n = source.read(buffer, 0, Math.min(buffer.length, start - skipped)); if (n < 0) throw new EOFException(); skipped += n; }
                while (remaining > 0) { int n = source.read(buffer, 0, Math.min(buffer.length, remaining)); if (n < 0) throw new EOFException(); out.write(buffer, 0, n); remaining -= n; }
            }
            out.flush();
        } catch (IOException ignored) { }
    }
    private static String line(InputStream in) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream(); int b;
        while ((b = in.read()) != -1) { if (b == '\n') { byte[] data = bytes.toByteArray(); if (data.length == 0 || data[data.length - 1] != '\r') return null; return new String(data, 0, data.length - 1, StandardCharsets.ISO_8859_1); } if (bytes.size() >= 8192) return null; bytes.write(b); }
        return null;
    }
    private static void reply(OutputStream out, int code, String status, String type, byte[] bytes, boolean head, String extra) throws IOException {
        headers(out, code, status, type, bytes.length, extra); if (!head) out.write(bytes); out.flush();
    }
    private static void headers(OutputStream out, int code, String status, String type, int length, String extra) throws IOException {
        String headers = "HTTP/1.1 " + code + " " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + length + "\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n" + (extra == null ? "" : extra) + "\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
    }
    private static String mime(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".glb")) return "model/gltf-binary";
        if (lower.endsWith(".gltf")) return "model/gltf+json";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}
