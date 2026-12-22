## 1. Governor render target, tracking target and rate step

- [x] 1.1 Replace the fixed 20 fps bottom, 45 Hz line and fixed ladder with a clamped tuning of floor, target and step, building the ladder from 60 fps down by the step to the floor.
- [x] 1.2 Read the three values from the host config's top level and `plugins.desktop` block, and report them in status lines.
- [x] 1.3 Accept `t<floor>,<target>,<step>` lines on the governor control pipe beside `0` and `1`.
- [x] 1.4 Cover defaults, floors, targets, steps, clamping, config reading and status keys in the host tests.
- [x] 1.5 Re-pin the reviewed host source fingerprint in the prerequisite producer.

## 2. Adaptive FPS section in Render

- [x] 2.1 Define Tracking target, Render target and Rate step once for the Render model, Run values, packaging and the live route.
- [x] 2.2 Draw the Adaptive FPS section on Desktop: the switch, then the three steppers in one row, greyed while the switch is off or the run's host cannot take them.
- [x] 2.3 Save them with the Desktop Run settings, carry them into packaged host configs and send them live to a running host.

## 3. Rename Adaptive FPS

- [x] 3.1 Name the switch, its messages, docs and tests Sync render with tracking.

## 4. Smaller Upscale values

- [x] 4.1 Accept 40%, 33% and 25% in the runtime, the panel's Upscale list and Run values.

## 5. Default and no unused-Upscale label

- [x] 5.1 Name Render's return-to-source item Default and remove the "Not used by this app" label and its docs.
