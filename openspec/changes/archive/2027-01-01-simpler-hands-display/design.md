# Design

## Context

The Display tab, the Display box and the layer cards each carried part of one show and hide choice.

## Decisions

- One `skeleton` value in the page display store (`xrb.hands.display`) backs the header switch and the Skeleton checkbox, so nothing migrates.
- The comparison skeletons keep their saved keys: `raw` is the first skeleton card's Input skeleton and `layer` the second's, so a saved choice opens to the same picture; any other value is ignored.
- Only `skeleton` and the mesh go to the drawing route; Input skeleton stays in the viewer.
