## Context

With the console drawer closed the document scrolls, and the overlay scrollbar of the page started below the sticky
header plus the workspace's top padding and ended the bottom padding above the status bar. With the drawer open,
`console-layout.css` makes the workspace (`body > .ds-workspace-layout`, or Hands' under `#hands-app`) the scroller, and
its bar was measured as an ordinary scroll region: the workspace's box, clipped by the header and the drawer.

The App card draws its sections from `model.app`: `own` (the app's settings, the first titled App) and `libraries` (each
library the app consumes, titled by the library's label or app name). A library app that consumes itself, as UI Kit does,
got its own library as a library section.

## Decisions

- One rule for the main scroll area: the page's bar and the workspace's bar while the drawer is open both start the
  `--ds-workspace-block-start` token below the header and end `--ds-workspace-block-end` above the bottom chrome. The
  workspace is recognised by the same selector `console-layout.css` uses.
- A library is the app's own when its catalog key (the library id) is the selected project's key. The model marks it
  `own`; the card titles it App. Its section keeps the library's section key, so a remembered open tab still opens it.
- When the app also has its own settings, the library's settings follow the app's own inside the first section (App),
  and no second App tab is drawn. A remembered tab of the library's old section falls back to the first tab, which is App.
- Not built: when both the app's own settings and its own library have small tabs, the App tab would need one strip or
  two; no app has this, so it is left undecided.
- A colour parameter belongs to a dropdown when it is declared right after that single choice and its `when` names only
  that choice. The model moves it onto the dropdown (`color`), and the card passes a `ColorSwatch` as the field's `after`,
  as Pointer does, with the spoken name `Choose <label>`. A colour error shows as the field's error and lights a small
  tab's dot like any other.
- `.field-with-status` holding a swatch uses `minmax(0, 1fr) max-content`, so the dropdown shrinks by the swatch and its
  gap (16px, the same as Pointer's) and the swatch never leaves the field at narrow widths.

## Risks

- A library whose colour is declared away from its dropdown, or depends on more than one sibling, keeps its labelled
  field. That is the existing look and stays correct.
