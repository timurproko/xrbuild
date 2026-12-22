## Why

A toast could be drawn over a modal dialog. A Rebuild needed toast that arrived while Update needs attention was open covered the dialog's Retry button, because every new toast moved the toast layer to the front of the page's top layer. A modal dialog asks for a decision first, so it must always stay in front.

The Rebuild needed toast could also come before the status bar's Rebuild it points at. After a plugin setting that needs a rebuild was saved on the Plugins page, the page learned from its host read that a rebuild was needed but told the status bar only when a later project or plugin list read ended; any redraw of the Apps detail in between raised the toast first.

## What Changes

- While a modal dialog is open, a new toast or another top-layer element opening no longer brings the toasts to the front; they wait under the dialog and its scrim.
- When the last modal dialog closes, the toasts come back in front of the overlay scrollbars and a fullscreen viewer, and their actions work again.
- Remove the toasts' unused listener for a dialog-open event, whose purpose was the opposite rule.
- The Rebuild needed toast appears only once the status bar shows Rebuild. While the bar does not show it yet, the toast waits.
- The status bar tells the page when it starts or stops showing an item, so a waiting toast appears as soon as Rebuild shows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: modal dialogs stay in front of toasts, whichever appears first, and the Rebuild needed toast follows the status bar's Rebuild.

## Impact

Only the shared toast component changes, so every panel page and plugin page that shows toasts follows the rule. Toasts keep their place, timing, actions and their order in front of overlay scrollbars when no modal dialog is open. While a modal dialog is open, a toast cannot be pressed until the dialog closes.

The Rebuild needed toast of a locked Publish or Build keeps its text, action and closing on the Apps, Plugins and Settings pages. While the bar shows Restart instead of Rebuild, or hides Rebuild while a rebuild settles, the toast waits until the bar shows Rebuild.
