## Why

On Headset, the Build checkbox names only the checked mode. A dropdown like Run's Cable pill names both package modes and shows which one is selected.

## What Changes

- Replace the Headset Build checkbox with the same design-system pill Select used by Cable. List Embedded first and Published second.
- Keep the existing per-project package setting: absent means Embedded, and the previous unchecked value means Published. Leave the other platforms' controls and both build paths unchanged.

## Capabilities

### Modified Capabilities

- `platform-targets`: Describe the Headset Build content choice and its compatibility with saved settings.

## Impact

The control panel's Headset Build row and its browser coverage change. The package settings schema, publication checks, target inputs and artifacts do not change.
