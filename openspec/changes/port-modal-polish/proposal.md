# Proposal

## Why

The shortcut's occupied-port dialog does not match maintenance progress dialogs, and its continuation hint is misleading while switching. Maintenance jobs need an effective Cancel action even while Git checkout is stalled.

## What Changes

- Match the startup dialog to Rebuilding/Updating: spinner header, borderless shared log with an inset copy icon, no visible checkout/log paths, and right-aligned Keep it running and Stop and switch actions.
- Hide the setup-continuation hint throughout an explicitly confirmed port switch.
- Expose Cancel in Updating and Rebuilding, terminate owned running process trees, stop subsequent steps, retain safe retry state and close the dialog with a cancelled result.
- Cover occupied-port presentation and cancellation with focused browser/process/checkout tests and before/after screenshots.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Shortcut conflict presentation and cancellable maintenance jobs with safe retry.

## Impact

Startup UI and its explicit asset allowlist; shared progress dialog/styles; job process ownership and update Git/build execution; checkout recovery; focused tests and startup/update documentation. No new dependencies, device operations, default workspace changes or listener-switch permission changes.
