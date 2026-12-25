## Why

When a restart or a development reload needs the updated browser files, the panel replaces the page and holds its last frame until the new page has loaded. For the five or more seconds that takes, the picture is frozen: the Reloading spinner stops and nothing answers the pointer or keys. That freeze feels broken.

## What Changes

- On Apps, Plugins and Settings, the panel asks the browser to load the updated page out of sight (a speculation-rules prerender) while the current page keeps working: it scrolls, answers the pointer and keeps its Reloading status moving, with sending controls still paused during a restart.
- The hidden page reports when it has drawn and its startup reads have finished; the current page then switches to it as soon as no press, key or write is under way. The switch shows the finished page with the saved view, with no held frame or loading state.
- A write from the current page while the hidden page loads loads it again, so the switch never shows data from before the write. A development change during the load does the same.
- Where the browser cannot load the page out of sight (another browser, the preload setting off, a background tab, DevTools attached) or the hidden page does not start in time, the reload holds the old frame as before.
- A per-component hot swap was weighed and not taken: an Update restart changes many plain modules with page-wide state, which a component swap cannot replace, so it would fall back to a full reload anyway.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: a panel-initiated reload loads the updated page in the background and switches to it once ready; the held frame remains the fallback.

## Impact

Browser code of the control panel only (`ui/features/shell/background-swap.js`, `ui/design-system/theme.js`, `ui/features/shell/page-loading.js`, `ui/features/shell/panel-swap.js`, `ui/features/shell/panel-reload.js`, `ui/features/console/update-notice.js`, `ui/pages/index.html`). Hands, Debug and Calibration do not opt in and keep the held reload; Hands keeps a single-owner session that a hidden second copy must not claim. The server is unchanged.
