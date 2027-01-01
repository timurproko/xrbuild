# Tasks

## 1. Runtime readback and marker

- [x] 1.1 Add the layer's ignoreDepthValues, the multisample extension and the draw path to the XR readback and its validation.
- [x] 1.2 Make the projection layer without a depth format when the test-only page marker is present, also after the layer is made again.

## 2. Foveation lanes

- [x] 2.1 Run three Foveation lanes from 0 to 1 while running and keep the draw path in report.json.
- [x] 2.2 Trace the eye surface with Meta's GPU profiler during each hold, log it, and end each lane with whether Foveation reached the drawing.

## 3. Documentation

- [x] 3.1 Update docs/pc-checks.md row 14 and the specs.
