## Context

The design system's Switch already draws a state word; a `bare` flag left it out, and several settings switches carried
that flag without needing to. Dropdowns drew their chosen option with an accent colour and a check inset to the chevron's
centre, while menus used a text tick, an SVG check or only the colour. The Domain folder button asked the server to open
the package's data folder and fell back to the nearest existing parent with a toast.

## Decisions

- The state word sizes to its longer value with two hidden pseudo-elements holding On and Off, so switching words never
  moves the switch or the row's right edge.
- The chosen look is one rule set in `design-system.css` for `[role=option][aria-selected=true]` in dropdown lists and for
  checked `menuitemradio`, `menuitemcheckbox` and `aria-current=page` items in menus, with the multiple-choice box shared
  the same way. Components only mark their items with those roles; their own check drawings are removed.
- `packageDataFolder` returns the folder and whether it exists: LocalLow\<Domain> with a Domain, Local\Apps\<package ID>
  without. `GET packages/data-folder` reads it and `POST packages/open-data-folder` opens it only when it exists. The
  panel's `packageDataFolder` method is the seam tests use to point at temporary known folders.
- The Other tab reads the folder when it changes, on window focus and visibility, and every five seconds only while it
  is missing and drawn. The last answer per folder is kept, so a redraw does not enable the button before the check
  returns. The button uses `aria-disabled` rather than `disabled`, so it keeps focus and its tooltip by keyboard, and an
  id lets a card redraw give keyboard focus back to it.
- The Update label's tooltip is the same title the Update dialog's header shows, from `reviewTitle` in the rebuild
  dialog module, cached per offer.
- The Mouse cursor's preview is a swatch Select over `cursorDot` with the options off (Ring) and on (Ring with dot), so
  saving, live updates and the runtime's `ring-dot` are unchanged.

## Risks

- A folder made while the panel's window is hidden is noticed on the next focus or visibility change, not before.
