## 1. Governor floor and tracking target

- [x] 1.1 Replace the fixed 20 fps bottom and 45 Hz line with a clamped tuning pair, building the ladder from the floor.
- [x] 1.2 Read the pair from the host config's top level and `plugins.desktop` block, and report it in status lines.
- [x] 1.3 Accept `t<floor>,<target>` lines on the governor control pipe beside `0` and `1`.
- [x] 1.4 Cover defaults, floors, targets, clamping, config reading and status keys in the host tests.

## 2. Sync render sliders in Render

- [x] 2.1 Define Lowest render rate and Tracking target once for the Render model, Run values, packaging and the live route.
- [x] 2.2 Draw both sliders under the switch on Desktop, greyed while the switch is off or the run's host cannot take them.
- [x] 2.3 Save them with the Desktop Run settings, carry them into packaged host configs and send them live to a running host.

## 3. Rename Adaptive FPS

- [x] 3.1 Name the switch, its messages, docs and tests Sync render with tracking.

## 4. Smaller Upscale values

- [x] 4.1 Accept 40%, 33% and 25% in the runtime, the panel's Upscale list and Run values.

## 5. Default and no unused-Upscale label

- [x] 5.1 Name Render's return-to-source item Default and remove the "Not used by this app" label and its docs.
