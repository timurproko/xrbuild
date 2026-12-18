# Tasks

## 1. The Corrective skeleton is a pose-space engine that owns smoothing

- [x] 1.1 Add the pose corrector kernel, module and settings so the Corrective skeleton fits a rigid palm, filters bone directions, locks learned bone lengths and projects finger hinges while owning smoothing and prediction.

## 2. The layer card shows eight live settings

- [x] 2.1 Add optional settings on registrations and a `configure` call on correction instances and the stage, so the ingress keeps the stage and the tracked hands when only setting values change.

## 3. Raw comparison draws a correction-Off skeleton

- [x] 3.1 Draw the comparison skeleton through a viewer-only filter with correction Off at the same display time, never feeding input, gestures or mesh.

## 4. Tests, bench variants and documentation cover the engine

- [x] 4.1 Add the bench variant, the sideways-bend metric, the results page and the plugin documentation, with tests for settings clamping, live configure and held provenance.
