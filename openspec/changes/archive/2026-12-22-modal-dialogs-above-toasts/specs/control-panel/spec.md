## ADDED Requirements

### Requirement: Modal dialogs stay in front of toasts

A modal dialog and its scrim SHALL always be drawn in front of toasts, whether a toast appeared before the dialog opened or while it was open, so no toast covers a dialog's text or buttons. When the last modal dialog closes, toasts SHALL return in front of the overlay scrollbars and their actions SHALL work.

#### Scenario: Toast while a dialog is open

- **WHEN** a Rebuild needed toast appears while Update needs attention is open
- **THEN** the dialog and its scrim are drawn over the toast, and the toast does not cover Retry

#### Scenario: Dialog opening over a toast

- **WHEN** a modal dialog opens while a toast is showing
- **THEN** the dialog and its scrim are drawn over the toast

#### Scenario: Dialog closes

- **WHEN** the last modal dialog closes while a toast is showing
- **THEN** the toast is drawn in front again and its action works
