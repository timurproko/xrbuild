## 1. Load the updated page out of sight

- [x] 1.1 Add `ui/features/shell/background-swap.js`: prerender the page's own address with a speculation rule, follow the hidden page's reports and switch with `replacePanelDocument(doc, { held: false })`.
- [x] 1.2 Report `started`, `drawn`, `ready` and `gone` from the hidden page in `ui/design-system/theme.js`, and opt Apps, Plugins and Settings in with `data-background-swap="data-panel-loaded"`.
- [x] 1.3 Route the restart swap (`ui/features/shell/panel-swap.js`) and the development page swap (`ui/features/shell/panel-reload.js`) through the background swap.

## 2. Switch without a trace

- [x] 2.1 Switch only when the hidden page's startup reads finished and no press, key or write is under way; load it again after a write, a further development change or a changed address.
- [x] 2.2 Restore the saved view in the shown page and drop the restart handoff (`ui/features/shell/page-loading.js`); show a carried Update notice only once the page is shown (`ui/features/console/update-notice.js`).
- [x] 2.3 Cover the background swap with a browser test that keeps prerendering on, reaching the page through its tab (`test/browser-fixture.ts`).

## 3. Keep the held reload as the fallback

- [x] 3.1 Fall back to the held reload when the browser cannot prerender, the tab is hidden, the hidden page does not start or is dropped three times.
- [x] 3.2 Describe the background swap in the development guide and the design-system notes.
