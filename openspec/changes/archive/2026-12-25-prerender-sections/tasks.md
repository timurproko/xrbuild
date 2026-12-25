## 1. Load the sections out of sight

- [x] 1.1 Add `ui/features/shell/section-prerender.js`: speculation rule for the menu's other sections, kept a short while after close, loaded again after a write or when old; mount it from the Apps header and the shared tool navigation.
- [x] 1.2 Hold writes and repeating timers of a prerendering page until it is shown, and raise `xrb-write` after finished writes (`ui/design-system/theme.js`).

## 2. Hold the rest until shown

- [x] 2.1 Open the Hands, Apps, console and Debug event streams, start the Hands session routes and repeat panel polls only once shown (`ui/shared/prerender.js` and its callers, `embedded/plugins/debug/browser/board.mjs`).
- [x] 2.2 Never stop a Debug session from a page that was loaded out of sight and never shown.

## 3. Cover and describe it

- [x] 3.1 Browser tests: hidden pages make no write, hold no stream and no Hands session request, a shown page works, a write loads the sections again, and a browser without prerendering loads normally.
- [x] 3.2 Describe the section prerender in the development guide and the design-system notes.
