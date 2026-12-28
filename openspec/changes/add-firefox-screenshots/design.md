# Design

## Context

Chromium and Edge previews are captured with `Page.captureScreenshot` over the debugging pipe on stdio 3 and 4. Firefox has no pipe. Its only remote protocol is WebDriver BiDi over a WebSocket.

## Decisions

### WebDriver BiDi over a port on 127.0.0.1

Firefox starts with `--remote-debugging-port 0`. It picks a free port on 127.0.0.1 and writes `{"ws_host","ws_port"}` to `WebDriverBiDiServer.json` in its profile, which is the panel's own temporary profile. The panel polls for that file, refuses any host other than 127.0.0.1 or localhost, connects to `ws://host:port/session` and sends `session.new`. A capture is `browsingContext.getTree` with depth 0, the first context with an http or https address, and `browsingContext.captureScreenshot`, which returns a base64 PNG of the viewport with the page's HTML over its canvas.

### One session, held for the preview's life

Firefox allows one BiDi session at a time. The panel opens it as soon as the browser listens and keeps it until the browser exits, so a capture never races another client for it. The cost: no other program can drive that preview remotely while it runs. When another program got there first, the capture says so.

### Keep the browser process

On Windows, Firefox's launcher process hands the window to a child and exits at once. The panel then counted the preview as ended while the window stayed open, and Stop could not close it. `--wait-for-browser` keeps the launcher alive until the browser closes, and the panel's tree kill ends both.

### One camera per run control

The panel extension host mounts a run contribution into every run control: the Apps run bar and the header's run control, which only Plugins and Settings show. One shared button moved into whichever control mounted last, often the hidden header one, so the run bar lost its camera after Start. Each run control now gets its own button, and all of them share one enabled state.

## Risks

- The remote agent shows a striped address bar and a robot icon in windowed Firefox previews, and it applies Firefox's recommended automation settings to the preview's temporary profile.
- Firefox was checked by hand in Firefox 162 on Windows. Hosted CI has no Firefox, so the automated tests drive the protocol with a stand-in socket that answers with Firefox 162's recorded shapes.
