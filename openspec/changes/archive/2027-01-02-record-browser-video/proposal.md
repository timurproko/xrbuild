## Why

Browser runs cannot currently record their own preview into the Recorder. The request approves recording a launch-owned Chromium viewport live with FFmpeg instead of the earlier MediaRecorder route, while retaining one-eye files and the existing Recorder.

## What Changes

- Record the launch-created Chromium page, and refuse a preview whose identity or route cannot be verified.
- Encode the chosen format live with the existing hardware capability probe and the shipped FFmpeg, preserving partial fragments in the existing store.
- Keep Gecko and unverified previews unavailable with a reason; retain the shared slot, viewer and single Save… command.

## Impact

Affects browser preview ownership, video recording and the Recorder's existing storage.
