## Why

The page can be cut to 20 fps even with green hand tracking. A fast tracker that was previously slow can stay at that cap indefinitely, and comparing the setting currently requires restarting the app.

## What Changes

- Use actual page cadence and each running input's timing to test and retain only useful reductions below the existing green hand threshold. Probe higher rates after recovery and back off failed probes.
- Let the running desktop app's Adaptive FPS switch apply a temporary host override with confirmation, independent of the saved launch value.

## Capabilities

### Modified Capabilities

- `hand-input`: pacing decisions, recovery and temporary changes to the governor.
- `control-panel`: live desktop Render switch and host confirmation.

## Impact

Native host scheduling and status, managed desktop run controls, diagnostics documentation and their tests. No changes to tracking models, camera configuration, visual quality, badge thresholds, provider ABI or saved settings format.
