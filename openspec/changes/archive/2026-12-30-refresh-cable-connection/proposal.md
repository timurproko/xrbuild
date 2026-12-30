# Proposal

## Why

A headset that remains plugged in can be missing from the Cable status after using WiFi. A fresh check should make recoverable detection failures easier to resolve without unplugging the cable or disturbing other devices.

## What Changes

- Refresh Cable inventory on selection and after an application-owned debugging-mode transition.
- Offer an accessible refresh action on the disconnected Cable status, with a bounded targeted reconnect only for an identified offline device when idle.
- Keep diagnostics and Play admission tied to fresh inventory and preserve the other connection controls.

## Capabilities

### Modified Capabilities

- `platform-targets`: Cable status refresh, scoped recovery and diagnostic feedback.

## Impact

Control-panel connection status, the Run row, the shared badge component and headset connection tests.
