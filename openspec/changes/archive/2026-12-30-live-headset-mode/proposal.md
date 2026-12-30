# Proposal

## Why

A person cannot change a local headset app's appearance while it runs without stopping and entering another session.

## What changes

- Allow a managed Headset Run to switch its temporary Mode after the headset confirms a drawn frame.
- Keep one alpha-blend session for eligible Runs and preserve the app's background for opaque VR.
- Explain unavailable Mode and explicit VR recovery, and reconcile delayed or stale requests.

## Capabilities

### Modified capabilities

- `platform-targets`: Live local Headset Run appearance and its lifecycle.

## Impact

The local panel, runtime settings channel, headset launch and runtime drawing change. Build, Publish and packaged apps retain their saved Mode behavior.
