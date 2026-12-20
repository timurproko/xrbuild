## Context

Before this change a preset held one correction choice. Smoothing (a pre-filter module that owns smoothing) and Constraints (a post-filter module) already run in two separate stages of the hand input path, so running both needs a list of choices and a shared budget, not a new engine.

## Decisions

- A correction is `{ version: 2, layers: [{ key, enabled, settings }], stored? }`, where `stored` keeps the settings of modules no layer uses now, so removing or replacing a layer never loses its values. There is at most one layer per place: Smoothing's place takes any non-post-filter module, Constraints' place takes `core/constraints`. The list is stored with Smoothing first, so its order is the run order.
- A version 1 choice is read as a list of one layer and is rewritten as version 2 only when the person edits correction.
- The live descriptor is a stack whose key joins its layers' keys; the runtime acknowledges that key. A version 1 descriptor parses as a stack of one.
- Each frame's stages share one `CorrectionBudget` that resets at the start of every capture push and display sample. A layer that overruns the shared 2 ms allowance is bypassed with the existing failure state.
- The Hand an app reads carries no joint rotations. The preview draws axes from the Constraints rotations in the viewer comparison, and hand mesh plugins that declare `joint-frames-v1` get them from the chain's final output.
- Finger hinge stays on Constraints only, as the hinge answer was move.
- Hand mesh modules read the final skeleton and know nothing of which layers produced it.

## Risks

An older runtime that cannot read a stack keeps showing the existing rebuild guidance.
