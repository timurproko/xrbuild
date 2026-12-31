## Context

`useFloatingDialog` opens the running test's dialog with `show()` in the top layer. A top-layer scrim lets clicks
through, so the hook made every part beside the dialog's path to `<body>` inert, except the part holding the header and
the notices. The status bar (`footer.ds-status-bar`), its More menu and the console drawer (`#ds-console`) are `<body>`
children, so they were made inert and sat under the scrim, as did the page's one layer of drawn scrollbars, the
drawer's bars among them.

## Decisions

- The status bar, the More menu and the drawer are left out of the inert pass. The backdrop's bottom edge is set from
  the top of the status bar or the open drawer (`--ds-dialog-floating-bottom`), so they stay bright.
- The floating dialog's backdrop is painted in `--ds-surface-page` instead of the translucent `--ds-surface-scrim`, so
  the page between the header and the status bar or drawer is hidden in either theme. Only the running test's dialog
  uses the hook, so other dialogs keep the scrim. Its header band shares the page surface; its border and shadow still
  set it apart.
- The page's scrollbar layer is no longer made inert as a whole. Each bar in it whose region is around the dialog or
  inside a part made inert is made inert instead, as it appears; the drawer's bars stay live.
- The dialog is clamped between the header and the status bar or open drawer, with its height capped to that space. A
  `ResizeObserver` on the status bar and the drawer re-places it when the drawer opens, closes or is resized; the place a
  person dragged it to is kept, so it returns there when the drawer closes.
- The console's Escape rule ignores a floating dialog, which takes no Escape itself, so Escape closes the drawer beside a
  running test. A modal photo viewer still takes Escape first.

## Risks

- In a very short window with a tall drawer, the dialog shrinks to the space left and scrolls inside; the drawer's
  height can be dragged smaller.
