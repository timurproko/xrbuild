# Design

## Context

The panel opens a Browser preview in the browser the panel page is open in: it finds the program that holds the page's connection and starts a new window of it with a temporary profile. Screenshots then read that window's page through a connection opened at start. Chromium-based browsers were captured with `Page.captureScreenshot` over the DevTools pipe on stdio 3 and 4. Firefox-based browsers have no pipe; their only remote protocol is WebDriver BiDi over a WebSocket.

## Decisions

### No single protocol reaches both engines

Chrome 159, started with `--remote-debugging-port`, serves the DevTools protocol only: a WebDriver BiDi `session.new` on its port is refused. Chromium reaches BiDi only through a separate mapper (ChromeDriver or the `chromium-bidi` package) that itself runs over the DevTools protocol. Firefox has dropped the DevTools protocol. So the panel keeps one capture path, `previewPageCapture`, and each engine supplies its own connection behind it.

### The engine is read from the browser's files

Every Firefox-based browser ships the Gecko library `xul.dll` beside its program: Firefox, LibreWolf, Waterfox, Floorp, Zen and Tor Browser alike. No Chromium-based browser ships it. The panel checks for that file next to the program it found; the program's name is not consulted. This needs no new PowerShell and works for portable copies.

### Engine table

`ENGINES` maps each engine to its start arguments, its standard streams and the capture it opens when the browser starts. Chromium: `--user-data-dir`, `--remote-debugging-pipe`, window position and size flags, and pipe handles on stdio 3 and 4. Gecko: `--new-instance --wait-for-browser --profile`, `--remote-debugging-port 0`, `--left --top --width --height`, and a BiDi session held for the preview's life.

### WebDriver BiDi over a port on 127.0.0.1

A Firefox-based browser started with `--remote-debugging-port 0` picks a free port on 127.0.0.1 and writes `{"ws_host","ws_port"}` to `WebDriverBiDiServer.json` in its profile, which is the panel's own temporary profile. The panel polls for that file, refuses any host other than 127.0.0.1 or localhost, connects to `ws://host:port/session` and sends `session.new`. A capture is `browsingContext.getTree` with depth 0, the first context with an http or https address, and `browsingContext.captureScreenshot`, which returns a base64 PNG of the viewport with the page's HTML over its canvas.

### One session, held for the preview's life

Firefox allows one BiDi session at a time. The panel opens it as soon as the browser listens and keeps it until the browser exits, so a capture never races another client for it. The cost: no other program can drive that preview remotely while it runs. When another program got there first, the capture says so.

### Keep the browser process

On Windows, a Firefox-based browser's launcher process hands the window to a child and exits at once. The panel then counted the preview as ended while the window stayed open, and Stop could not close it. `--wait-for-browser` keeps the launcher alive until the browser closes, and the panel's tree kill ends both.

### One camera per run control

The panel extension host mounts a run contribution into every run control: the Apps run bar and the header's run control, which only Plugins and Settings show. It mounts a control's contributions again whenever that control's run starts or stops, or starts or stops showing frames. One shared button moved into whichever control mounted last, often the hidden header one, so the run bar camera came and went while an app launched and ran. Each run control now gets its own button, and all of them share one enabled state.

### Camera size

The camera icon draws at 90% of `--ds-header-control-icon-size`, so it sits a step smaller than Stop and Pause beside it.

## Risks

- The remote agent shows a striped address bar and a robot icon in windowed Firefox-based previews, and it applies Firefox's recommended automation settings to the preview's temporary profile.
- A browser on neither engine is started as Chromium. Mainstream Windows browsers are all on one of the two.
- Hosted CI has no Firefox-based browser, so the automated tests drive BiDi with a stand-in socket that answers with Firefox 162's recorded shapes, and tell the engine from a LibreWolf-shaped folder.
