## Why

Several small things in the control panel read differently from the rest of it. The Pointer tab's Controller switch and a
few other switches had no On or Off word beside them. Menus that pick a value marked it each in their own way, unlike the
dropdowns. The Domain field's folder button opened a folder above the one it names, with a notice, before the app had made
its folder, and with a Domain set it aimed at the app's folder inside the Domain instead of the Domain's own. The Update
label used a colour of its own and a tooltip that did not match the Update dialog, and a Cable or WiFi switch showed a
Refreshing pill that said nothing yet. The Mouse cursor's Ring took a separate Dot switch, where the Pointer tab picks its
style on a picture.

## What Changes

- Switches in the settings cards, Pointer's Controller switch included, show On or Off on their right. The word takes the
  width of the longer one, so the switch stays in place. Switches in table cells, the Hands layer header and switches with
  side labels keep their look.
- A menu item that is a current choice shows the dropdown's chosen look: the accent colour and the same check at the same
  inset, or the dropdown's checkbox where several can be chosen. One design-system rule draws both. Action items and
  disabled items are unchanged.
- The Domain field's folder button opens the Domain's own folder when a Domain is set, and the app's folder under Apps
  without one. While that folder is missing the button is disabled but focusable, its tooltip and description read Folder
  not created yet, and a press does nothing. It enables without a reload once the folder appears.
- The Update label takes the Update dialog's soft blue, and its tooltip reads the dialog's header, such as 3 new changes.
- While the Headset connection is read after a switch, a spinner takes the Cable or WiFi dropdown's chevron and no
  Refreshing pill shows; screen readers still hear Refreshing.
- The Dot picture in the Pointer style menu and swatch fills the Ring's width.
- The Mouse cursor's Ring preview is a button that picks Ring or Ring with dot, with the Dot switch gone; the saved value
  is unchanged.

## Capabilities

### Modified Capabilities

- `control-panel`: switch words, the shared chosen look in menus, the Update label, and the Mouse cursor's Ring choice.
- `platform-targets`: the Headset connection shows its read as a spinner in the connection dropdown.
- `windows-package-storage`: which folder the Domain field's button opens, and its state while that folder is missing.
- `scene-cursor`: Ring or Ring with dot is picked on the cursor preview.

## Impact

Control-panel UI and design system (`design-system.css`, switch, menu and preset components, the settings sections),
the status bar, and the packaging route that reads and opens the Domain field's folder (`GET packages/data-folder` is
new; `POST packages/open-data-folder` opens only an existing folder). Saved settings and Run values are unchanged.
