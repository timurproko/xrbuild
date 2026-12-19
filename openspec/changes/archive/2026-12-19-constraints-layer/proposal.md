# Proposal

## Why

Tracked fingers bend sideways at their middle and end joints, bend backward at the end joint and spread wider than a hand can. Smoothing's Finger hinge removed part of that, only when Smoothing was on and at the cost of display lag. Gestures, apps, recordings and meshes need correct bone orientations whether or not Smoothing runs.

## What Changes

- Add a Constraints layer (`core/constraints`, label Constraints) that fixes bone orientations on the final joints: after Smoothing, or after the SDK filter when Smoothing is not selected. It runs at capture and again on every shown frame's predicted joints.
- Solve each finger by damped least squares in its own frame, with soft joint limits, a pull of the end joint toward two thirds of the middle joint, and a fingertip held where it was measured. Keep 21 joint rotations per hand in the runtime.
- Declare six settings: Finger hinge, Joint limits, Spread limit, DIP follows PIP, Thumb hinges and Fingertip hold.
- Add a `post-filter` filtering policy, accepted from core modules only.
- Move Finger hinge out of Smoothing. Smoothing settings go to version 2, and a saved version 1 choice loses that one value on load.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: The picker offers Constraints; the Smoothing card shows seven settings.
- `hand-postprocessing`: A post-filter policy and the Constraints module; Smoothing no longer enforces hinges.
- `hand-input`: Where a post-filter module runs, and what gestures read.

## Impact

Hands runtime ingress, the correction stage and contract, the module registry, the Hands Layers card and the hand correction documents change. Off stays byte-for-byte today's path. A saved Smoothing choice migrates on read; nothing saved is rewritten until the person edits it.
