# Corrective skeleton: measured results

The Corrective skeleton is a pose-space engine that owns smoothing and prediction. This page records what it measures
against the SDK with correction Off on the two recorded sessions. Distance to the provider's joints uses the provider as
reference, not physical truth: the SDK filters those same points, so a constrained model can differ from them
legitimately. Read distance beside jitter, bone variation, angle jumps, sideways bend, fault recovery and cost.
Correction stays off by default. Definitions of the shared metrics are in [the stability benchmark](hand-stability-bench.md).

## What the engine does

1. An outlier gate (the shared joint gate) holds joints that jump and releases them after a few consistent samples.
2. The pose is the wrist, the palm's rotation, the knuckles in the palm frame and 15 world-space bone directions. The
   palm is one rigid body: its pose is the best fit of a learned palm shape to six measured points, and a point more than
   3 cm from that fit is dropped and the palm is fit again.
3. Constraints: bone lengths (learned by the shared bone-length learner, blended with this frame's measured length by
   **Bone length lock**), palm shape (**Palm rigidity**) and a hinge projection of the middle and end finger joints and the
   thumb end joint (**Finger hinge**).
4. One Euro filters on the wrist vector, the palm rotation and each unit bone direction (**Palm steadiness**,
   **Finger steadiness**, **Responsiveness**).
5. Sampling predicts the pose to the display time (**Prediction**, 0 to 50 ms) with window-style velocity gating, and never
   re-derives lengths from the predicted points. **Outlier rejection** turns the gate off.

All eight settings appear on the Corrective skeleton layer card in Hands and apply to the running filter without a reset.
Defaults: steadiness 1.5 Hz for palm and fingers, responsiveness 1, prediction 50 ms, bone length lock 0.75, palm
rigidity 0.3, finger hinge 0.5, outlier rejection on.

## Reproduction

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-correction-variants.ts --json ../pose-evidence/quality.json
node --test packages/runtime/test/hand-correction-pose.test.ts
```

Seed 12345, display lead 30 ms, drops 1/3/10, Node 24, Windows x64. The variants run the real correction stage
(`HandCorrectionStage`) on the recorded frames, so what is measured is what the app runs. Rig is 5615 frames and touch is
203 frames; the recordings and their hashes are those of [the refiner results](hand-refiner-results.md).

## Quality (distances in mm, bone variation in percent)

| Recording / metric | SDK, correction Off | Corrective skeleton | Hinge 0 |
| --- | --- | --- | --- |
| Rig still jitter | 0.291 | 0.299 | 0.301 |
| Rig angle jumps | 18 | 10 | 11 |
| Rig median bone variation | 7.7 | 3.6 | 3.6 |
| Rig sideways bend over 15° | 6.3 % | 0.4 % | 6.7 % |
| Rig still distance, worst joint group | 1.1 | 4.5 | 4.5 |
| Rig display error with 30 ms lead | 4.50 | 7.13 | 5.81 |
| Touch still jitter | 0.561 | 1.30 | 1.28 |
| Touch angle jumps | 0 | 0 | 0 |
| Touch sideways bend over 15° | 7.1 % | 0.0 % | 6.9 % |
| Touch still distance, worst joint group | 2.3 | 3.8 | 3.5 |

Hinge 0 removes the sideways-bend constraint, which is why its sideways fraction is the provider's and its lag is lower:
the hinge projection costs about 1.3 mm of display error at a 30 ms lead.

## Targets that were not met

The plan set numeric targets before the engine existed. Four are not met, and the numbers above are the honest result:

- **Still jitter** is 0.299 mm on the rig against 0.29 mm. Without prediction it is 0.280 mm.
- **Display error at 30 ms lead, hinge 0** is 5.81 mm against 5.5 mm. At the default hinge it is 7.13 mm.
- **Bone length lock 1 and palm rigidity 0.7** were planned as defaults. On the rig they put joints 5.6 to 11 mm from the
  provider and tripled jitter, because the provider's own bone lengths vary by 3 to 5 mm and the shared learner is biased
  toward its high-water mark. The defaults are 0.75 and 0.3 instead.
- **Joint-drop recovery** for a 10-frame drop is one frame (about 17 to 21 ms) slower than Off. The other twelve
  schedules, on both recordings, recover no slower than Off, with the three-frame fingertip schedule level at 50 ms.

## Cost

The module's own cost is about 0.015 ms mean per hand for `process` and under 0.001 ms for `sample`
(`packages/sdk/test/hand-refiner-cost.ts` now also times `display`). Run through the cost harness, which restarts the stage whenever the set of hands changes, the same stream reports 0.29 ms
mean and 0.45 ms P95 per hand. That is about twenty times the direct measurement and the cause was not found, so the
mean target of 0.1 ms is met by the direct measurement only. The 2 ms allowance and its failure latch are unchanged.
