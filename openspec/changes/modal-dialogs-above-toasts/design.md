## Context

Toasts live in one manual popover layer per document (`ui/toast.js`). In the browser's top layer the element shown last is drawn in front, so the toast layer hid and showed itself again when it got its first toast, when a fullscreen viewer changed and when another top-layer element announced itself with `xrb-layer-open` (the overlay scrollbars do). A modal dialog opened with `showModal()` is also in the top layer, so a toast raised while it was open landed in front of it.

## Goals / Non-Goals

**Goals:** A modal dialog and its scrim are always drawn in front of toasts, whichever appeared first; toasts come back in front of the overlay scrollbars when the last modal dialog closes.

**Non-goals:** Change where toasts sit, how long they stay, their actions or styles; change non-modal dialogs, menus or tooltips; hide or queue toasts while a dialog is open.

## Decisions

- Raising the toast layer does nothing while `dialog:modal` matches in the document. A toast that arrives then stays under the dialog, and the page outside the dialog, toasts included, is inert as usual for a modal dialog.
- The document listens for `close` in the capture phase, because a dialog's close event does not bubble, and raises the toasts again when no modal dialog is left.
- Drop the `xrb-dialog-open` listener. Nothing dispatches that event, and its stated purpose (toasts in front of a newly opened dialog) is the opposite of this rule.

## Risks / Trade-offs

- A toast's action cannot be pressed while a modal dialog is open. The dialog asks for the decision first; the toast is still there when it closes.
- A plugin page that opens a modal dialog inside a shadow root is not seen by `dialog:modal` in the document; its toasts behave as before.

## Validation

Capture the Apps page in Chrome with Update needs attention open and a Rebuild needed toast, before and after. A Chrome test opens the dialog, raises the toast, and reads what is drawn in front at the toast's Rebuild button with pointer events ignored; it then closes the dialog, checks the toasts are back in the top layer and in front, opens the dialog over the toast, and presses Rebuild after it closes.
