## Why

Headset Debug Tests can inherit a low-resolution or VR-only Output, and long technical checks can leave the wearer in the headset while it prepares, measures or waits. Give all tests the same temporary starting picture and keep wearer time for short observations.

## What Changes

- Prepare the disposable headset app, including embedded packages, in MR at Render scale 200% with Anti-aliasing On. Preserve Render comparisons and saved Output.
- Limit a full test to one wearing block of at most five minutes. Group embedded package observations before the separate off-head server check.
- Keep one short worn Headset VR and MR comparison instead of counting frame times from an unverified off-head session.

## Capabilities

### Modified Capabilities

- `pc-checks`: Temporary headset Output and bounded wearer observations in Debug Tests.

## Impact

- Higher render quality and fewer benchmark combinations change what is comparable to earlier reports. Off-head page service and sustained XR frame delivery are separate observations.
- Browser, Desktop and normal headset launches keep their existing settings.
