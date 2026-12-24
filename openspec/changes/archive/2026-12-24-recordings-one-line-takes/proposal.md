## Why

Each take in the Recordings drawer took two lines, renaming opened a field wider than the drawer's other controls, and
the only Delete was a toolbar button acting on the selected take. Playback sat in its own strip of boxed Play and Stop
text buttons below the drawer header, using height the list could have. The Builds list already shows the wanted shape:
one line per item in regular mono text with dot separators, and buttons that appear on the right while an item is
hovered without changing the item's look.

## What Changes

- Each take is one line in the Builds list's title style: its name, then its range and kinds, joined by dots. A long
  name gives way first and ends in an ellipsis.
- Hovering or focusing a take shows its Rename (pencil) and Delete (trash) icon buttons on the right, as on a Builds row,
  without changing the row's background or text. Touch screens show them always. The toolbar Delete is removed.
- Rename, from the take's button or its context menu, opens the shared name editor on the same line at a typical name's
  width, so the row keeps its height.
- Playback moves into the drawer header after the Recordings title: Play and Stop as icon buttons in the run-control
  pill style with Play and Stop tooltips, then the In/Out slider and the time. The header keeps its usual height.
- Console tab registration gains a `center` mount in the drawer header that takes the width between the tab's title and
  its toolbar actions while it has content.
- The shared icon set gains a pencil icon.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-recorder`: one-line takes with hover Rename and Delete, a same-line rename field, and playback in the drawer
  header.
- `recorded-input`: the drawer transport sits in the header, and Play and Stop are icon buttons named by tooltips.
- `panel-plugin-contributions`: console tabs can place controls in the drawer header between the title and the toolbar
  actions.

## Impact

The Recordings drawer and its browser tests, the console drawer's header layout for contributed tabs, the shared icon
set, and the recorder, Hands, recorded-input and embedded-extension guides. Recording, playback, trimming and the
library's revision checks behave as before; there is still no pause action, because the playback backend has none.
