## Context

The recorder plugin draws its drawer through the version-1 browser host: `consoleTabs.register` returned `toolbar`
(the header's right-hand actions), `strip` (a fixed row under the header) and `body` (the scrolling list). The header's
grid centres a content-sized middle column that Logs and Jobs use for their filter groups. Builds rows use the shared
`.item` grid with a stripe, a main column whose title is regular mono text, and an aside whose delete button is hidden
until the row is hovered or focused.

## Decisions

- **A header `center` mount for contributed tabs.** Packing the transport into the right-aligned toolbar actions would
  squeeze the slider beside the close button. Instead each contributed tab gets its own mount in the header's middle
  column. While that mount has content the header's grid gives the middle column all the free width, so the slider can
  stretch; Logs and Jobs keep their centred filters. The addition is backward compatible: `strip` stays for plugins that
  use it.
- **Run-control pill for Play and Stop.** The app header's run control (play, pause, record) is the style asked for.
  The transport reuses `.xrb-run-control` and `.xrb-run-button` at the drawer header's 28px control height rather than
  adding a new button style.
- **No pause.** The playback backend offers select, play, stop and seek, and Stop keeps the position. Adding a pause
  would change playback behaviour, so the pill keeps Play and Stop.
- **Rows reuse the Builds `.item` grid.** The name, range and kinds share the title line; the aside holds the two icon
  buttons. Hover and focus only change the buttons' opacity, matching Builds; the selected take keeps its accent.
- **The name is a button with an inner text span.** Chrome draws no ellipsis on a button's own text, and the global
  button minimum width kept a narrow name from shrinking, so the button sets `min-width: 0` and the span carries the
  ellipsis.
- **Delete acts on its own take.** A take's Delete confirms by name and deletes that take without selecting it. It is
  unavailable while a capture is recording or saving, while playback holds that take, or while another change or an
  unsaved trim or position edit is pending, and the confirmation rechecks this before deleting.

## Risks / Trade-offs

- [The header has less room than the old strip at narrow widths] → the slider shrinks first, to a minimum width, and
  the name in each row ellipsizes; the browser test checks the transport stops short of the header actions at 480px.
- [Removing the toolbar Delete removes a keyboard path that acted on the selected take] → each take's Delete is
  reachable by Tab, and focusing it shows it.
