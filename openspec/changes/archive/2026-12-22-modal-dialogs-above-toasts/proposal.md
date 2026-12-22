## Why

A toast could be drawn over a modal dialog. A Rebuild needed toast that arrived while Update needs attention was open covered the dialog's Retry button, because every new toast moved the toast layer to the front of the page's top layer. A modal dialog asks for a decision first, so it must always stay in front.

## What Changes

- While a modal dialog is open, a new toast or another top-layer element opening no longer brings the toasts to the front; they wait under the dialog and its scrim.
- When the last modal dialog closes, the toasts come back in front of the overlay scrollbars and a fullscreen viewer, and their actions work again.
- Remove the toasts' unused listener for a dialog-open event, whose purpose was the opposite rule.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: modal dialogs stay in front of toasts, whichever appears first.

## Impact

Only the shared toast component changes, so every panel page and plugin page that shows toasts follows the rule. Toasts keep their place, timing, actions and their order in front of overlay scrollbars when no modal dialog is open. While a modal dialog is open, a toast cannot be pressed until the dialog closes.
