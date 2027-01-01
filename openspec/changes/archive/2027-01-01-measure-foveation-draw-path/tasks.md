# Tasks

## 1. Readback

- [x] 1.1 Add the layer's ignoreDepthValues, the multisample extension and the draw path to the XR readback, its validation and report.json.

## 2. Marker

- [x] 2.1 Make the projection layer without a depth format when the test-only page marker is present, also after the layer is made again.

## 3. Foveation lanes

- [x] 3.1 Run three Foveation lanes that each go from Foveation 0 to 1 while running, and keep the draw path in report.json.

## 4. GPU profiler

- [x] 4.1 Trace the eye surface with Meta's GPU profiler during each hold, log it, and end each lane with whether Foveation reached the drawing.

## 5. Missing reading

- [x] 5.1 Read a lane with no GPU trace as a missing reading so the run reads incomplete, never done, and update docs/pc-checks.md and the specs.
