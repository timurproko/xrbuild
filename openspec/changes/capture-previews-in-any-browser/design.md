# Design

## Context

The panel opens a Browser preview in the browser the panel page is open in: it finds the program that holds the page's connection and starts a new window of it with a temporary profile. Screenshots then read that window's page through a connection opened at start. Chromium-based browsers offer the DevTools protocol over a pipe. Firefox-based browsers offer only WebDriver BiDi over a WebSocket.

## Decisions

### No single protocol reaches both engines

Chrome 159, started with `--remote-debugging-port`, serves the DevTools protocol only: a WebDriver BiDi `session.new` on its port is refused. Chromium reaches BiDi only through a separate mapper (ChromeDriver or the `chromium-bidi` package) that itself runs over the DevTools protocol. Firefox has dropped the DevTools protocol. So the panel keeps one capture path, `previewPageCapture`, and each engine supplies its own connection behind it.

### The engine is read from the browser's files

Every Firefox-based browser ships the Gecko library `xul.dll` beside its program: Firefox, LibreWolf, Waterfox, Floorp, Zen and Tor Browser alike. No Chromium-based browser ships it. The panel checks for that file next to the program it found; the program's name is not consulted. This needs no new PowerShell and works for portable copies.

### Engine table

`ENGINES` maps each engine to its start arguments, its standard streams and the capture it opens when the browser starts. Chromium: `--user-data-dir`, `--remote-debugging-pipe`, window position and size flags, and pipe handles on stdio 3 and 4. Gecko: `--new-instance --wait-for-browser --profile`, `--remote-debugging-port 0`, `--left --top --width --height`, and a BiDi session held for the preview's life.

## Risks

- A browser on neither engine is started as Chromium. Mainstream Windows browsers are all on one of the two.
- Hosted CI has no Firefox-based browser, so the automated tests drive BiDi with a stand-in socket that answers with Firefox 162's recorded shapes, and tell the engine from a LibreWolf-shaped folder.
