## Context

The Cameras section at `/calibration/` pairs two cameras for hand tracking. Its capture flow is broken and out of date.
The native tracker reads its own rig file through its Calibration data path, and no code in this repository passes that setting
to the Cameras section's output.

## Goals / Non-Goals

**Goals:** remove the section, its plugin export and its section-only code, tests and docs; keep the Hands provider,
recordings, the calibration data path setting, the calibration format reader and the fusion code; send the old address to Apps.

**Non-Goals:** removing the native-rebuild export or the camera bridge, which retained sources and tests use; removing
the fit functions that retained marker and fusion code use.

## Decisions

- The `native-rebuild` export and the bridge stay, because retained tests and package scripts still call the bridge.
- `/calibration/` answers with a 302 to `/`, for GET and HEAD; other methods get 405, as other retired routes do.
- The calibration reader and format stay, so saved results can still be read.
