# Proposal

## Why

Three small panel UI defects: the finished Update dialog shows a copy button with nothing to copy, a View job button that is not needed, and two primary buttons (Restart and Close); the Hands grid starts at opacity 0.5, which is too strong; the colour popover's hue slider thumb sits above the centre of its track; and the empty Analytics card says "No data." while the Jobs card says "No jobs yet.".

## What Changes

- Maintenance progress dialog: the copy action shows only while the log box is visible; View job is removed from the dialog; when Restart is offered the actions are Restart (primary) and Close (secondary), otherwise Close stays the single primary action.
- Hands Setup grid opacity defaults to 0.1 when nothing is stored; a stored value is kept.
- The hue slider thumb is vertically centred on its taller track, matching the normal slider.
- The empty Analytics card reads "No data yet.", matching the Jobs empty note.

## Capabilities

### Modified Capabilities

- `control-panel`: copy appears only with a visible log; dialog actions without View job; Analytics empty note.
- `hands-module`: new requirement for the grid opacity default of 0.1.

## Impact

- `packages/control-panel/ui/features/console/rebuild-dialog.js`, `design-system.css`, `hands.js`, `app.js`, focused tests under `packages/control-panel/test/`.
- The failed-Update hint "View job for recovery details." is reworded to point at the log in the dialog.
