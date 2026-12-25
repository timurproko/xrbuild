## Context

Toasts live in one manual popover layer per document (`ui/design-system/enhancers/toast.js`). In the browser's top layer the element shown last is drawn in front, so the toast layer hid and showed itself again when it got its first toast, when a fullscreen viewer changed and when another top-layer element announced itself with `xrb-layer-open` (the overlay scrollbars do). A modal dialog opened with `showModal()` is also in the top layer, so a toast raised while it was open landed in front of it.

The Rebuild needed toast (`components-rebuild`) is raised from `renderDetail` in `ui/features/apps/workflow.js` whenever the selected app's Publish or Build is locked until a rebuild. The status bar's Rebuild (`ui/features/console/status-bar.js`) follows what the page pushes with `renderHost`, which runs after a project or plugin list read, and the bar's own status reads. `loadHost` keeps the host read at once but pushes it to the bar only after the plugin list read that follows, which is slow on a real panel. About seventy places redraw the Apps detail, so the toast could come first.

## Goals / Non-Goals

**Goals:** A modal dialog and its scrim are always drawn in front of toasts, whichever appeared first; toasts come back in front of the overlay scrollbars when the last modal dialog closes. The Rebuild needed toast never appears while the status bar does not show Rebuild, and appears as soon as it does.

**Non-goals:** Change where toasts sit, how long they stay, their actions or styles; change non-modal dialogs, menus or tooltips; hide or queue toasts while a dialog is open; change when the bar shows Rebuild, the maintenance priority, or the Rebuild needed toast's text, action or closing.

## Decisions

- Raising the toast layer does nothing while `dialog:modal` matches in the document. A toast that arrives then stays under the dialog, and the page outside the dialog, toasts included, is inert as usual for a modal dialog.
- The document listens for `close` in the capture phase, because a dialog's close event does not bubble, and raises the toasts again when no modal dialog is left.
- Drop the `xrb-dialog-open` listener. Nothing dispatches that event, and its stated purpose (toasts in front of a newly opened dialog) is the opposite of this rule.
- The Rebuild needed toast's raise checks the bar: it happens only while the bar shows Rebuild. The check lives in one place (`syncRebuildToast`), used by `renderDetail`.
- The bar announces a change in what it shows with an `xrb-status-shown` event on the document, after it has drawn it (the bar draws synchronously). The Apps page script listens and runs the same toast check for the selected app, so a waiting toast follows the label at once without a full redraw.
- `shows(id)` on the status bar answers whether it shows an item now, so the page reads the bar's own decision (priority, a settling rebuild, a closed session) instead of repeating it.

## Risks / Trade-offs

- A toast's action cannot be pressed while a modal dialog is open. The dialog asks for the decision first; the toast is still there when it closes.
- A plugin page that opens a modal dialog inside a shadow root is not seen by `dialog:modal` in the document; its toasts behave as before.
- While Restart has priority over Rebuild in the bar, the Rebuild needed toast waits until Restart is done and Rebuild shows. Build and Publish still show they are locked until a rebuild.
- In the Plugins page case the Rebuild needed toast now appears when the bar's Rebuild does, at the end of the slow plugin list read, a little later than before.

## Validation

Capture the Apps page in Chrome with Update needs attention open and a Rebuild needed toast, before and after. A Chrome test opens the dialog, raises the toast, and reads what is drawn in front at the toast's Rebuild button with pointer events ignored; it then closes the dialog, checks the toasts are back in the top layer and in front, opens the dialog over the toast, and presses Rebuild after it closes.

A second Chrome test saves a plugin setting on the Plugins page while the host answers that a rebuild is needed, holds the project and plugin list reads, and makes the Apps detail redraw with a panel event; it records every moment the toast is up while the bar has no Rebuild. Before, the toast appeared in that window; after, it waits and appears with Rebuild once the reads end.
