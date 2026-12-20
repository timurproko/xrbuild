## Why

`joint-frames-v1` sends a frame for every joint, but it does not distinguish a solved thumb from the palm frame used when the thumb is unsolved. A hand mesh processor needs both a rest reference and an explicit indication that the final pose has usable thumb frames.

## What Changes

- Define a palm-relative thumb rest frame and the meaning of the accompanying thumb joint frames for left and right hands.
- Carry the optional rest frame from the layer chain's final skeleton to declaring processors through both gateways without identifying the supplying layer.
- Preserve the existing frame exchange when a consumer or gateway does not support the addition, and preserve the existing mesh fit when the thumb rest frame is absent.

## Capabilities

### New Capabilities

### Modified Capabilities

- `hand-postprocessing`: Optional thumb rest reference within `joint-frames-v1`.

## Impact

The layer output, the mesh client used by SDK apps and the Hands page, and the managed and packaged gateways gain an optional field. The capability list, skeleton positions, existing finger rotations, and UI controls are unchanged. Processor adoption is separate work after the core contract lands.
