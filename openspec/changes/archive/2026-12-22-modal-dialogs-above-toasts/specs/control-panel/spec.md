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

### Requirement: The Rebuild needed toast follows the status bar's Rebuild

The Rebuild needed toast of a Publish or Build locked until a rebuild SHALL appear only once the status bar shows Rebuild, never before it. When the bar starts showing Rebuild while the selected app is locked, the toast SHALL appear then.

#### Scenario: Saving a plugin setting that needs a rebuild

- **GIVEN** the selected app shows Build on the Plugins page and the person saves a plugin setting after which the host needs a rebuild
- **WHEN** the page learns a rebuild is needed before the status bar shows Rebuild
- **THEN** no Rebuild needed toast appears until the status bar shows Rebuild, and the toast appears once it does

#### Scenario: Rebuild hidden by a higher priority

- **GIVEN** Build is locked until a rebuild while the status bar shows Restart instead of Rebuild
- **WHEN** Restart is no longer needed and the bar shows Rebuild
- **THEN** the Rebuild needed toast appears after the bar shows Rebuild
