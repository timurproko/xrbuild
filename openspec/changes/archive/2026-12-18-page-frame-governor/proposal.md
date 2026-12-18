## Why

Camera tracking and the page share one GPU. When the page renders at 60 fps with little GPU time to spare, each inference queues behind render frames and tracking falls (the same 10 ms render gave 31 Hz tracking at 60 fps and 59 Hz at 30 fps). Input must stay steady however much the page's frame rate drops.

## What Changes

- The native host steps the page's windowless frame rate 60, 45, 30, 20 while a camera tracker is slow and GPU-bound, and back up one level at a time when it has headroom. The presenter keeps presenting every vsync.
- Each change is logged and the Debug Session card shows the page rate limit and the governor's last change.
- `--frame-governor=off` or `"frameGovernor": false` in the config file (the desktop Run setting **Frame-rate governor** writes it to `plugins.desktop`) turns it off; the host then behaves as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: adds the page frame-rate governor requirement.
- `debug-module`: the session topic also carries the page rate limit and the governor line.

## Impact

`native/host` (main loop, session topic, command line, config key) and the control panel (a desktop Run setting, Frame-rate governor, saved as `plugins.desktop.frameGovernor` and kept in Build and Export as a top-level `frameGovernor: false`), plus the test input plugin's inference-time options. No plugin ABI change: the governor reads the existing `hand_timing_v1` inference spans.
