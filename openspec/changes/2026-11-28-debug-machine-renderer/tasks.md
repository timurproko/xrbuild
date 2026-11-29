# Tasks

## 1. Machine topic

- [ ] 1.1 Add the host sampler for CPU, memory, GPU load and video memory that runs only while `core.machine` is watched; test start, stop and the two-sample warm-up with a fake counter source.
- [ ] 1.2 Omit unreadable counters, log each failure once and keep publishing the rest; test with failing counters.

## 2. System record

- [ ] 2.1 Publish `core.system` once after start with machine and provider details and replay it to late clients; test the record contents with fixed inputs.
- [ ] 2.2 Republish when the display view changes; test the 2D/3D switch.

## 3. Renderer topic

- [x] 3.1 Collect renderer counters after each eye pass while `core.renderer` is watched and sum calls and triangles per frame; test mono and stereo frames with a stub renderer.
- [x] 3.2 Report per-frame differences when the app disabled automatic counter reset, without changing renderer settings; test both reset modes.

## 4. Cards and presets

- [ ] 4.1 Add the machine card with four meters, totals, unavailable fields and a short history; test rendering from recorded messages in light and dark.
- [ ] 4.2 Update the built-in Performance and Everything presets, leaving edited presets unchanged; test reset and the edited-preset case.
- [ ] 4.3 Document the three topics and their limits in the Debug guide.
