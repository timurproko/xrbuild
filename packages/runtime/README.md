# App runtime

A standalone source package for three.js apps. Vite compiles its TypeScript and optional JSX entries; no host, repository checkout or environment variable is needed for browser emulation.

```js
import { createApp } from '@app/runtime';
import { mountApp, useRuntime, useFrame } from '@app/runtime/react';
import { Button } from '@app/runtime/ui';
```

React controls live at `@app/runtime/ui/react`. The runtime owns the renderer, cameras, frame clock, input and immersive session; React mounts components into that existing scene. `useRuntime()` returns the managed app, whose `runtime` property exposes the lower-level engine. Install `three`; React consumers also install React 19, React DOM and Fiber 9.

For an offline source distribution, copy this complete directory into the app as `runtime/` and declare `"@app/runtime": "file:./runtime"`. Install dependencies and run the app's ordinary Vite dev/build scripts. No imports leave this package. The panel supplies the same package in its managed dependency snapshot.

## Standalone constrained hand mathematics

`@app/runtime/hand-refiner` is an opt-in dependency-free entry, separate from rendering and live input.
It exports readonly pose/anatomy/frame/state/result types, `defaultHandAnatomy`, `neutralRefinerPose`,
`forwardHandKinematics`, `constrainRefinerPose`, `HAND_PARENTS`, `HAND_ANGLE_LIMITS` and `handBoneLengths`.

```ts
import { defaultHandAnatomy, neutralRefinerPose, forwardHandKinematics } from '@app/runtime/hand-refiner';
const joints = forwardHandKinematics(neutralRefinerPose(), defaultHandAnatomy(), 'right');
```

Coordinates and lengths are panel metres; angles are radians. Palm quaternions are `[x,y,z,w]`.
The canonical right hand has fingers along +Y and thumb toward -X; left hands reflect local X before palm rotation.
The wrist plus palm rotation plus four angles per finger give 26 degrees of freedom. Thumb CMC opposition has
its own broad range; non-thumb angles are spread/MCP/PIP/DIP. Fixed base offsets and three finger segments
make all 20 output bones exact to floating-point precision. Limits are operational, not clinical anatomy.
Inputs and previous state are readonly and never mutated. Capture timestamps must be on one mapped monotonic
clock, not render time. Unavailable results intentionally contain no pose; callers must not reuse an expired hand.
Exact lengths apply only to this module's FK/refinement output: later independent coordinate filtering can undo them.
This entry does not enable correction in SDK input, gestures, recording or mesh; integration is separate.

### Refinement transition and evidence

`refineHandStep(frame, previousState, {graceMs, limits?})` accepts exactly 21 `joints` and aligned `scores`,
`captureTimeMs`, `handId`, `handedness`, `sourceId`, `epoch` and `geometryRevision`.
Pass `null` initially and after source retirement. Require `graceMs` from the caller's actual existing policy
(0..400 ms, including any stricter source-age cutoff). A fresh frame cannot refresh unsupported-joint ages;
repeated/backwards captures return `available:false, reason:'stale-capture'` without advancing state.
Unknown side or a cold unsupported/degenerate palm returns no pose. Context changes and long capture gaps reset
anatomy/history. No support through grace returns `available:false` with null state; never reuse an earlier pose then.
The owner must also discard state on explicit empty frames/stop and apply its wall-clock source timeout when no
new capture arrives: this pure function has no ambient clock and does not poll or retain absent hands.

Provider scores remain untouched. Separate internal trust considers score, adjacent length consistency,
isolated jumps relative to neighbours/palm, predicted-pose distance and age since accepted support.
Zero-score/nonfinite coordinates cannot affect fitting or calibration. `provenance` is `observed` for accepted
measurements displaced at most 2 mm, `corrected` for larger accepted displacements and `held` for imputed/rejected
measurements. It is not sensor ground truth. `residualM` is raw-to-refined Euclidean distance (null for nonfinite raw
positions), not a replacement confidence score. State retains per-joint accepted support capture times.

Anatomy uses one robust bounded default-scale seed, then requires at least 12 fully supported stable samples
spanning 500 ms, at most 1.5% relative median absolute dimension deviation, to personalize all 20 lengths.
Accepted anatomy is frozen until reset; unsupported/noisy samples never relearn it. Calibration may introduce a
one-time geometry change. High native scores cannot reveal inaccessible camera truth or hidden provider prediction.

`limits:false` disables angle clipping in the transition, `constrainRefinerPose(pose, false)`, and
`forwardHandKinematics(pose, anatomy, side, {limits:false})`. Mode changes reset state. Default wide bounds are
hard feasibility checks only; neither mode adds a typical-pose/mean-angle penalty. Thumb opposition uses its own
frame rather than generic swing caps. Error/lag comparisons with limits on and off belong in synthetic results.

## Retained app compatibility

Launch helpers emit the canonical app query namespace and the historical namespace for already-built apps. Readers accept either; input-off restrictions win if aliases disagree. Historical return targets use only their own namespace so an older destination can update projection or remove launch state without leaving stale canonical fields. Both preview projection channels remain supported. Headset launches use `app-xr=enter`, while previously installed start URLs are still accepted.
