# Proposal

## Why

A hand mesh fit takes about 20 ms and only one fit runs at a time, so each drawn frame shows a fit made from a skeleton two or three frames old. The runtime moves that fit as one rigid piece with the palm. The fingers keep the bend they had when the fit was made, so on a fast move they trail the skeleton like jelly and catch up when the hand stops.

## What Changes

- Draw each held fit with every finger bone following its own motion from the skeleton the fit was made from to the current final skeleton, blending vertices with weights derived from distance to those bones.
- Keep the residual gate, the retention lifetime and the palm placement unchanged. The weights use only the mesh vertices and the final skeleton, so no plugin protocol or layer is involved.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: current-pose mesh compensation follows finger bones, not only the palm.

## Impact

People see hand meshes stay on their fingers during fast moves. Plugins send the same data as before. Per frame the runtime skins about 2,900 vertices on the CPU for each hand that has a held fit, except while its palm anchor is held (drawn rigidly as before); only an exactly rigid move, such as a repeated sample, skips the work.
