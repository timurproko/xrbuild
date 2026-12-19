## Context

The layer's label is read from its registration in `hand-correction-modules.ts`. The picker, the layer card, the Display row and the Apps Hands dialog take it from there, so one label change renames all four.

## Decisions

- Change only the label. The module id `core/experimental-refiner`, the setting keys and settings version 1 stay, because presets, recordings and run overrides store the id.
- Leave the internal names that contain "corrective" (storage keys, colour variables, CSS hooks). They are not read by people and renaming them would reset a saved colour.
- Keep Finger hinge in Smoothing. Moving it belongs to the later Constraints layer.
- Archived changes are history and stay as written.
