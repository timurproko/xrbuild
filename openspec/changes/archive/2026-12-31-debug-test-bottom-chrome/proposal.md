## Why

While a Debug test ran, its dialog dimmed and locked everything below the header, the status bar and its drawers
included. A photo taken from the header camera during the test could not be opened in Recordings or copied until the
test ended, and in a small window the dialog covered an open drawer's controls. The page also showed through the
dimming behind the dialog, which drew the eye away from the test.

## What Changes

- The status bar, its More menu and a drawer opened from it, such as Recordings, Jobs or Logs, stay undimmed and in use
  while a test runs; only the page between the header and the status bar or the open drawer is locked.
- That page is hidden behind an opaque layer in the theme's own page surface, in the light and dark themes, so nothing
  of it shows through while the test's dialog is open, in every state of the dialog.
- The test dialog keeps between the header and the status bar or open drawer, moving and shrinking when the drawer
  opens, closes or is resized, and returns to its place when the drawer closes.
- The drawer's own drawn scrollbars stay in use, while the hidden page's scrollbars stay locked.
- Escape closes an open drawer beside the test dialog, after any photo viewer, and never reaches the test.
- The header camera is unchanged: it photographs the test's app whenever that app runs, as in a normal run, and waits
  while the test has not opened its app, such as during Hand appearance's question about the Quest's own hands.

## Impact

Affects the Debug module's Tests dialog (`useFloatingDialog`, the console drawer's Escape) and its spec. Other modal
dialogs keep their translucent dimming. The Recordings drawer, its viewer and capture are unchanged.
