# Design

## Markup only

The stylesheet and `design-system.js` bytes are pinned for the packaged setup, so the composites draw the existing classes, ids and data attributes and add no CSS.

## Status headers outside React

`preparation-progress.js` is served alone by the development command and read by Node tests, so it cannot load React; its two headers come from one local helper. `desktop-setup.js` and `package-setup.js` load the React header on demand. `session-closed.js` and `name-editor.js` load their React modules with the page (a stopped panel cannot serve a module later), and only in a window, so Node tests that import them stay loadable. `mesh-setup-view.js` keeps its own markup because its bytes are pinned.

## Autoclose

Two keys held one choice. `panel.progressAutoclose` survives. `readAutoclose` copies `panel.rebuildAutoclose` to it once when the surviving key holds no value, then removes the old key; a value under the surviving key is never replaced.

## Not built

The panel has no React notification or context-menu instance: toasts are the shared script `toast.js`, which also serves shadow-root embeds, and the context-menu handlers live in script controllers. They stay as they are until those areas move to React.
