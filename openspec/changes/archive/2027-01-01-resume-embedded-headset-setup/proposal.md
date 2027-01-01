## Why

The Embedded Headset package test accepts adb as proof of Headset Setup. In an adb-only workspace it copies UI Kit, then the packager refuses to build and the dialog hides the cause behind “Finish Headset Setup.”

## What changes

- Check the Build tab's Headset prerequisites before copying UI Kit.
- Reuse the Setup rows, licence acceptance and install jobs at preparation step 1. Continue the same run as soon as the prerequisites are ready.
- Show a short cause for a later preparation failure, while preserving the diagnostic in the report and log.

## Capabilities

### New Capabilities

### Modified Capabilities

- `debug-module`: Run the Embedded Headset package preparation against the actual Headset Setup checklist.

## Impact

Only the Embedded Headset package uses the new preparation gate. The packager's tool, signing and package admission rules remain unchanged. The change neither installs tools on Play nor changes UI Kit's saved settings. The existing physical Quest check remains a separate validation after the fix ships.
