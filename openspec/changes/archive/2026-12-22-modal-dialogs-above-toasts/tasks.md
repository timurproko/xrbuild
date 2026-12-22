## 1. Toasts wait under an open modal dialog

- [x] 1.1 Skip raising the toast layer while a modal dialog is open, and drop the unused dialog-open listener.
- [x] 1.2 Check in a Chrome test that a toast raised during a dialog, and a dialog opened over a toast, both leave the toast under the dialog.

## 2. Toasts come back when the last modal dialog closes

- [x] 2.1 Raise the toast layer again on a dialog's close when no modal dialog is left.
- [x] 2.2 Check in the same Chrome test that the toasts are back in the top layer and the toast's action works.

## 3. The Rebuild needed toast follows the status bar's Rebuild

- [x] 3.1 Let the status bar answer whether it shows an item and announce when what it shows changes.
- [x] 3.2 Raise the Rebuild needed toast only while the status bar shows Rebuild, and again when the bar starts showing it.
- [x] 3.3 Check in a Chrome test that a plugin setting save never shows the toast before the bar's Rebuild, and shows both once the reads end.
