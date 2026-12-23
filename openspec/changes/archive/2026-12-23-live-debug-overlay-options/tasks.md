## 1. Live options

- [x] 1.1 Return the shared overlay options and shortcut with the live Debug state, cached and dropped on Debug writes.
- [x] 1.2 Hand them to a running app once per change and redraw a shown overlay in place, replacing only the in-app choices the panel changed.

## 2. Live shortcut

- [x] 2.1 Add the host's shortcut command and status field, keeping visibility on rebind.
- [x] 2.2 Send a new shortcut to a running host that reports the field, from the Debug page and the Plugins page.

## 3. Overlay dialog

- [x] 3.1 Add the gear to the Runtime card's Debug tab and open the Overlay settings alone in a dialog built like the Hands dialog.

## 4. Tests and docs

- [x] 4.1 Test the live poll, the in-place redraw, the host guard and the dialog over a running app.
- [x] 4.2 Update the debug guide and the plugin's shortcut hint.
