## Why

The Apps Hands preset pill reads optional mesh readiness, so a skeleton-only run can show grey Ready while hand tracking is already running. The pill should use live provider evidence rather than inferring tracking from mesh, app frames, or a plugin version.

## What Changes

- Show green Running beside the app’s Hands preset while the matching provider is running. Return to grey Ready when tracking stops and the preset is ready.
- Keep existing prerequisite, startup, and error feedback and use the panel’s shared status chip styles. Add the Hands preset example to the Design status gallery.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Apps Hands preset status reflects live provider state without a reload.

## Impact

Apps settings, the panel’s live run/status presentation, and the Design status examples. No changes to acquisition, packageability, saved presets, or the native provider contract.
