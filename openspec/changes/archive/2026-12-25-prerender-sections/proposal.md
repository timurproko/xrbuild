## Why

Every product-menu click that leaves the page's own document is a full page load (Apps, Plugins and Settings switch in place): the new section downloads its browser files again and waits for its first reads before it shows, so switching between Apps, Hands, Cameras and Debug shows the Loading card for most of a second, and Apps for longer. Chrome can load those pages out of sight while the menu is open, so a click shows a page that is already drawn.

## What Changes

- When the product menu opens, or one of its items is hovered or focused, the panel asks the browser to prerender the sections a click would open (Hands, Cameras, Debug and Apps, never the page in view) with speculation rules. The rule stays a short while after the menu closes and is then dropped.
- A page the browser loaded out of sight holds its side effects until it is shown: writes wait, repeating timers and polls start only then, and the event streams, console stream and Hands session routes are not touched. Plain reads still run so the page is drawn when it is shown.
- A write finished in the page in view loads the sections again, except the Hands session's own status and heartbeat posts, the Cameras capture heartbeat and log lines; pages older than 30 seconds are loaded again when the menu opens.
- Where the browser does not prerender (feature absent, setting off, DevTools attached, memory pressure), the click is an ordinary navigation and loads the section as before.
- The menu asks for at most four pages.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the product menu loads the other sections out of sight, and a page loaded that way holds its side effects until shown.

## Impact

Browser code of the control panel (`ui/features/shell/section-prerender.js`, `ui/shared/prerender.js`, `ui/design-system/theme.js`, the Hands, Debug and Apps pages and the console stream) and the Debug plugin's board (`embedded/plugins/debug/browser/board.mjs`). The server is unchanged.
