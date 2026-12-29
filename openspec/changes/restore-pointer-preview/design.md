## Context

The Pointer preview is illustrative. Its framing does not depend on the 3D assets that the headset page loads. Pointer values still use the same saved and run-scoped settings paths.

## Decisions

- Draw the approved 720 × 405 illustration on a transparent Canvas 2D surface. Update it from the resolved settings and the current slider or trigger gesture.
- Render Controller models in Controllers while continuing to resolve it with the other Pointer preview values. Use the same switch, grid, select, colour and number controls as other tabs.
- Publish optimistic and settled Pointer choices to the existing settings tree, instead of rebuilding the detail page. Track pending writes by project and field.
