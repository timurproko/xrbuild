# Proposal

## Why

A layer such as Constraints fixes each joint's orientation, including the roll about each bone that joint positions alone cannot give. Hand mesh plugins fit from positions only, so a mesh can still twist a finger the layer had straightened. They need the layer's frames.

## What Changes

- Add an optional mesh protocol capability, `joint-frames-v1`, carrying 21 unit quaternions per hand in the keypoints' space whenever the final output of the hands layer chain has them, whichever layer supplied them, and never by naming a layer.
- Update the runtime and SDK mesh clients to offer it, read the layer's rotations for the shown joints and send them only when negotiated.
- Update the control-panel gateway and the native packaged gateway to accept the declaration, answer it only to a consumer that offered it, and relay it only to a processor that declared it.
- Update the mesh protocol documents.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: A fourth, optional mesh capability and what each side sends and answers.
- `hand-input`: The post-filter layer's rotations follow the joints shown at each sample.

## Impact

Plugins that do not announce the capability, consumers that do not offer it and runs where no layer supplies frames see no change. Older SDKs keep negotiating, because the gateway answers the new name only when it was offered. No MANO file, plugin or app API changes.
