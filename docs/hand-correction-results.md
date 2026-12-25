# Smoothing: measured results

Smoothing is a pose-space engine that owns smoothing and prediction. This page records what it measures
against the SDK with correction Off on the two recorded sessions. Distance to the provider's joints uses the provider as
reference, not physical truth: the SDK filters those same points, so a constrained model can differ from them
legitimately. Read distance beside jitter, bone variation, angle jumps, sideways bend, fault recovery and cost.
Correction stays off by default. Definitions of the shared metrics are in [the stability benchmark](hand-stability-bench.md).

## What the engine does

1. An outlier gate (the shared joint gate) holds joints that jump and releases them after a few consistent samples.
2. The pose is the wrist, the palm's rotation, the knuckles in the palm frame and 15 bone directions in the palm frame
   (the finger angles). The palm is one rigid body: its pose is the best fit of a learned palm shape to six measured points,
   and a point more than 3 cm from that fit is dropped and the palm is fit again.
3. Constraints on the skeleton's size and shape: bone lengths (learned by the shared bone-length learner, blended with
   this frame's measured length by **Bone length lock**) and palm shape (**Palm rigidity**). Finger hinges and joint
   limits are not here: they moved to the separate [Constraints layer](#constraints-measured-results).
4. A constant-velocity estimator (a Kalman filter) on the wrist vector, the palm rotation and each bone direction, updated
   at each pose's capture time, not at its arrival. Its measurement noise is the tracker's own, which grows with the hand's
   speed: the wrist's residual from a local quadratic fit measured on the PC on Dec 25 (check 10) is 0.5 to 0.7 mm below
   0.05 m/s, 0.9 to 1.5 mm to 0.15, 1.6 to 1.9 to 0.3, 2.4 to 3.0 to 0.5, 3.3 to 3.4 to 0.8 and 3.7 to 3.9 mm above
   (`hand-correction-estimator.ts`). Process noise is the hand's own dynamics, white acceleration. An innovation beyond 6
   standard deviations has its measurement doubted, so one glitch moves the estimate a fraction of a clean pose; three in a
   row restart that estimator at the measurement. **Steadiness** multiplies the assumed noise and **Responsiveness** the
   assumed acceleration.
5. Sampling carries each pose on from its capture time at the estimated velocity to the draw, and on from the draw by
   **Prediction**'s share of the [display lead](hands.md#to-the-time-the-frame-lights-the-panel), so 0% draws the hand
   where it is when the frame is drawn and 100% where it will be when the frame lights the panel. Each quantity is carried
   no further than its uncertainty allows (at most 8 mm of standard deviation per axis for the wrist), except that a moving
   hand is always kept up until the next pose is half an interval overdue, the hand filter's late-pose window, so tracking
   at 30 or 26 fps does not stop the hand between poses. A pose that stopped arriving is not carried on without limit.
   A rate no larger than about 2.5 times its own uncertainty is mostly noise and is carried on only in part (its share
   is v⁴ / (v⁴ + u⁴)), so a still hand is not moved by the noise of its velocity. Lengths are never re-derived from the
   predicted points.
   **Outlier rejection** turns both gates off.

All six settings appear on the Smoothing layer card in Hands and apply to the running filter without a reset. Defaults:
steadiness 1, responsiveness 1, prediction 100%, bone length lock 0.75, palm rigidity 0.3, outlier rejection on. The card
also shows three live readouts of the running layer: **Tracker noise** (the wrist's residual from a quadratic through
the 7 poses around it), **Drawn jitter** (the same residual of the drawn wrist over the 7 draws around it) and **Lag**
(how far the drawn wrist trails the tracker's own wrist path, counted while the hand moves over 0.3 m/s); the PC checks
measure lag the same way (the jitter is measured by the replay below). Smoothing settings version 2 dropped **Finger hinge**. Version 3 replaced **Palm
steadiness** and **Finger steadiness** (Hz) with **Steadiness**, and **Prediction** (ms) with a share. A saved version 2
choice becomes a steadiness of 1.5 Hz over the mean of its two cutoffs and a prediction of 100% for any positive
milliseconds (it predicted to the display time before) and 0% for 0; a saved version 1 choice is migrated by removing Finger hinge first.

## Replay of the PC's check 10 timelines

`packages/runtime/test/hand-correction-replay.test.ts` replays the wrists of the Dec 25 check 10 timelines
(`packages/sdk/test/data/hand-timelines-2026-12-25.json`, trimmed by `trim-timelines.mjs` to each pose's capture and
admit times and each draw's sample and display time) through the real Smoothing module at the PC's own admit, sample and
display times, with the recorded rig hand carried by each tracker wrist, and measures the moving (over 0.3 m/s) drawn
wrist the way the PC check does. At Prediction 100%:

| Present | Moving jitter | Bar | Lag | Bar (shipped page filter plus 1 mm) |
| --- | --- | --- | --- | --- |
| Default | 4.16 mm | at most 5.4 mm | 22.0 mm | 23.0 mm (shipped 22.0 mm) |
| Next refresh | 2.87 mm | at most 3.8 mm | 20.5 mm | 20.7 mm (shipped 19.7 mm) |

The shipped page filter drew 7.49 and 5.85 mm on the same timelines. The wrist is the only input the PC recorded, so the
fingers and the palm rotation are checked by the rig-recording benchmark below and by synthetic motion, not by this replay.

## Reproduction

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-correction-variants.ts --json ../pose-evidence/quality.json
node --test packages/runtime/test/hand-correction-pose.test.ts
node packages/sdk/test/hand-correction-cost.ts
```

Seed 12345, display lead 30 ms, drops 1/3/10, Node 24, Windows x64. The variants run the real correction stage
(`HandCorrectionStage`) on the recorded frames, so what is measured is what the app runs. The stage passes a tracker score a little over 1 (up to 1.04 on the rig recording) to the layer as 1, so the layer stays on through the whole recording and the old engine's column is measured the same way. Rig is 5615 frames and touch is
203 frames; the recordings and their hashes are those of [the refiner results](hand-refiner-results.md).

## Quality (distances in mm, bone variation in percent)

| Recording / metric | Provider | SDK, correction Off | Smoothing before (One Euro) | Smoothing now |
| --- | --- | --- | --- | --- |
| Rig still jitter | 0.478 | 0.313 | 0.293 | 0.369 |
| Rig angle jumps | 4 | 3 | 11 | 9 |
| Rig median bone variation | 7.4 | 7.5 | 3.3 | 3.3 |
| Rig display lag with 30 ms lead (RMS) | 6.18 | 4.58 | 5.70 | 6.51 |
| Touch still jitter | 1.332 | 0.773 | 1.275 | 0.638 |
| Touch angle jumps | 0 | 0 | 0 | 0 |
| Touch display lag with 30 ms lead (RMS) | 1.73 | 2.08 | 2.40 | 2.39 |

The old engine's column is the same bench run on the branch before this change (the bench's display metric was then called
display error), so the two Smoothing columns and the provider and Off columns come from the same recordings and seed. The
estimators hold a resting hand still: below a reference speed each one (palm position .12 m/s, palm rotation and finger
directions 2 rad/s or less) gets less process noise and more measurement noise, in proportion to how still it is, so the
tracker's jitter is not passed through. Constants were tuned only on this bench and on the replay above. With Prediction 0
the rig's still jitter is 0.326 mm, 0.013 mm above the SDK's 0.313 mm; the look-ahead adds the other 0.04 mm. The touch
recording's still jitter is 0.638 mm, under the SDK's 0.773 mm. The price is lag: the rig's is 0.8 mm above the old
engine's, and the replay's lag margin under the shipped page filter plus 1 mm is 0.2 and 1.0 mm.

Smoothing no longer straightens the fingers, so its sideways fraction is the provider's. Before version 2 the engine's
default hinge cost about 1.3 mm of display error at a 30 ms lead (7.13 mm against 5.81 mm, both measured before scores
over 1 reached the layer as 1) and brought sideways bend to 0.4 %; that work now belongs to Constraints, which also acts
after Off.

## Targets that were not met

The plan set numeric targets before the engine existed. Five are not met (the cost target is in the Cost section), and the numbers above are the honest result:

- **Still jitter** on the rig is 0.369 mm (0.326 at Prediction 0) against the plan's 0.29 mm and the old engine's 0.293 mm: 0.056 mm above the SDK path's 0.313 mm, and the touch recording is steadier than it.
- **A fade of the look-ahead at rest was tried and not kept.** A resting finger's estimated rate is noise, and carrying it to the draw adds 0.043 mm of the rig's 0.056 mm gap. Carrying each rotation or finger-direction rate only in proportion to its speed closes it, but noise and a real curl overlap in speed. Rig still jitter, angle jumps and the index tip's trail for a finger curling at 5 rad/s (30 and 26 fps, 69 ms lead; `hand-correction-turn.test.ts`):

| Look-ahead | Rig still jitter | Rig angle jumps | Curl 5 rad/s tip trail |
| --- | --- | --- | --- |
| Whole (kept) | 0.369 mm | 9 | 1 to 2 mm |
| Faded from 2 to 5 rad/s | 0.338 mm | 14 | 1 to 2 mm |
| Faded from 3 to 6 rad/s | 0.313 mm | 14 | 9 to 14 mm |
| Faded quadratically to 24 rad/s | 0.247 mm | 5 | 31 to 47 mm |

  Kept output per row: `stability-bench.txt` (whole), `stability-bench-fade-2-5.txt`, `stability-bench-fade-3-6.txt`, `stability-bench-fade.txt` (quadratic to 24 rad/s) with `turn-probe*.txt`. For the same drive the default branch's Smoothing trails a curl by 41 and 48 mm and a hand turning at 3 and 6 rad/s by up to 45.6 and 73.0 mm (`turn-probe-default-branch.txt`), more than any row here.

  The first row keeps a curling finger on the tracker and stays under the old engine's jumps (11); the others move the resting gap by 0.03 to 0.12 mm at the price of fast fingers or of jumps, so the gap to the no-layer path (0.056 mm) stays and goes to the merge card.
- **Display lag at 30 ms lead** is 6.51 mm on the rig against the old engine's 5.70 mm and the provider's 6.18 mm: the rest damping slows the estimate by 0.8 mm there.
- **Bone length lock 1 and palm rigidity 0.7** were planned as defaults. On the rig they put joints 5.6 to 11 mm from the
  provider and tripled jitter, because the provider's own bone lengths vary by 3 to 5 mm and the shared learner is biased
  toward its high-water mark. The defaults are 0.75 and 0.3 instead.
- **Joint-drop and garbage recovery** is slower than the SDK path on three of the twenty-six schedules: a 10-frame joint
  drop recovers in 50 ms on the rig and 33.5 ms on touch (SDK path 0), and a 10-frame zero-score schedule on touch in
  58.1 ms (SDK path 33.2). The other twenty-three recover no slower, the fingertip schedules faster (a three-frame
  schedule in 71.0 ms on the rig and 83.5 ms on touch, against the SDK path's 217 and 117 ms).

## Cost

`packages/sdk/test/hand-correction-cost.ts` times the stage's whole capture call (Smoothing, then Constraints for each hand) and
whole draw call, because the 2 ms allowance is charged per call across every hand and shared with Constraints. An
overrun drops that frame to the raw skeleton and resets the filter, and three in a row latch Smoothing off. On the rig
recording (5,615 frames, the one hand repeated under a second id for two hands, this PC, Node 24), three back-to-back runs of
this version and of the one before it, alternating, at a processor load of about 25 % before the first (`cost-head-*.json`,
`cost-default-branch-*.json`):

| Call | Hands | Mean | P95 | P99 | Max | Mean before | P99 before |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Capture | 1 | 0.13 to 0.15 ms | 0.23 to 0.33 ms | 0.38 to 0.52 ms | 0.89 to 0.96 ms | 0.31 to 0.34 ms | 1.12 to 1.31 ms |
| Capture | 2 | 0.34 to 0.36 ms | 0.99 to 1.23 ms | 1.16 to 1.41 ms | 2.34 to 2.94 ms | 0.67 to 0.72 ms | 2.14 to 2.53 ms |
| Draw | 1 | 0.04 ms | 0.07 to 0.09 ms | 0.10 to 0.13 ms | 0.49 to 1.02 ms | 0.06 to 0.07 ms | 0.22 to 0.25 ms |
| Draw | 2 | 0.08 to 0.09 ms | 0.22 to 0.29 ms | 0.26 to 0.33 ms | 0.96 to 1.10 ms | 0.12 to 0.13 ms | 0.39 to 0.47 ms |

A two-hand capture call stays under the 2 ms allowance at P99 with about 0.6 ms to spare. Its slowest call still passed
2 ms in each of these three runs; in three more runs counting them (`cost-over-allowance.txt`) none did, against 148 to 360
of the 5,615 calls in each run before. The mean per hand, 0.13 to 0.15 ms, is still above the plan's 0.1 ms target.

Two changes made the call cheaper. Neither changes a result: on both recordings every output of Smoothing, Constraints, the
bone stabilizer and the refiner is the same, bit for bit, as before (`identity.txt`).

- The shared bone-length learner (`hand-bone-lengths.ts`, which Smoothing's kernel and the bone stabilizer call, with
  evidence helpers the refiner also uses; Constraints does not call it) takes the medians and the upper quartile of its
  window by selection in place instead of sorting a copy each time. Its share of a two-hand capture call fell from 0.32
  to 0.09 ms on average. On its own this brought the two-hand P99 to 1.75 ms at a processor load of 4 % and to 1.80 to
  2.26 ms at 15 % (`cost-learner-only-*.json`), too close to the allowance.
- The kernel's quaternion rotation and its bone-length passes compute each point in place instead of allocating a new
  vector for every step.

Live in Chrome (the Hands page with Smoothing, 480 recorded two-hand frames pushed in real time, three runs of each version
alternating; `live-two-hands-*.json`), a push after the first took 0.58 to 0.61 ms on average and 1.2 to 1.6 ms at P99,
against 0.74 to 0.76 ms and 1.6 to 1.9 ms before. Every run of this version drew the raw skeleton only for the first
frame, whose push took 4.2 to 4.3 ms while the page compiled the code; before, one of the three runs also did so for
three later frames.
The allowance and its failure latch are unchanged.

## Constraints: measured results

Constraints is a separate layer (`core/constraints`) that fixes bone orientations on the final joints: after Smoothing, or
after the SDK filter when Smoothing is not selected. It runs at capture, so gestures, apps, recordings and meshes see
it, and again on every shown frame's predicted joints. The wrist, the knuckles and the thumb base never move; each
finger's middle and end joints are rebuilt from solved angles at the incoming bone lengths.

Each finger has a frame, the palm frame (handedness-aware, from the wrist and the index, middle and pinky knuckles)
turned by that finger's own MCP spread and flex, never built from its bent bones. The thumb frame is the palm frame with a
fixed opposition turn. The solver is damped least squares over six angles per finger (MCP flex and spread, PIP flex and
side, DIP flex and side) for three iterations, started from the angles measured in the incoming joints. Penalty rows carry
the soft limits (MCP flex -30 to 90°, spread within the **Spread limit** and shrinking to half at 90° flex, PIP -5 to
110°, DIP -10 to 90°), the pull of DIP toward two thirds of PIP (**DIP follows PIP**) and the removal of side angles
(**Finger hinge**). PIP, DIP and the fingertip are the targets; the fingertip's weight comes from **Fingertip hold**. A hard
stop 8° beyond a soft limit holds after the last iteration. The thumb has two angles at its base joint, one at its knuckle
and one at its end joint (**Thumb hinges**), in the frame whose rest direction and hinge axis were measured on the rig.
The 21 joint rotations of each hand are kept in the runtime beside the positions.

Defaults: Finger hinge 1, Joint limits on, Spread limit 20°, DIP follows PIP 0.3, Thumb hinges on, Fingertip hold 1.

### Reproduction

```sh
node --test packages/sdk/test/hand-constraints-bench.test.ts
node packages/sdk/test/hand-constraints-cost.ts
```

The bench replays the rig recording (3,403 right-hand frames) with Off and with Smoothing, applies the layer through the
stage's display call and measures each finger in its own frame (`fingerFrameMetrics`, beside the knuckle-line
`sidewaysBend`). Fractions are over finger samples; `reference` for distance is the same shown frame without the layer.

### Results

| Metric (rig) | Target | Off, input | Off + Constraints | Smoothing, input | Smoothing + Constraints |
| --- | --- | --- | --- | --- | --- |
| Side angle over 15° | at most 0.5 % | 4.93 % | 0.02 % | 6.09 % | 0.03 % |
| DIP backward over 20° | 0 | 0.35 % | 0 | 1.69 % | 0 |
| MCP spread over 30° | 0 | 3.29 % | 0 | 3.07 % | 0 |
| DIP more than 30° from 2/3 PIP | at most 10 % | 13.72 % | 0.02 % | 21.31 % | 0.02 % |
| Fingertips moved p50 / p95 (mm) | 2 / 6 |  | 0.06 / 4.68 |  | 0.07 / 4.66 |
| All finger joints moved p50 / p95 (mm) |  |  | 2.25 / 9.29 |  | 2.32 / 10.80 |
| Still-tip jitter, mean second difference (mm) | no worse than input | 0.221 | 0.227 | 0.260 | 0.272 |
| Thumb hinge-axis step p95 while straight (°) | 5 | 51.3 | 6.0 | 26.0 | 6.2 |

Bone lengths are preserved to rounding. A left hand gives the mirror image of the right hand's answer. A hand whose tracker reports no side is left as measured, because the palm frame needs one chirality and a wrong guess would pull a left hand's curl open.

### Targets that were not met

- **Still-tip jitter** is about 3 to 4 % above the input (0.227 against 0.221 mm after Off; 0.272 against 0.260 mm after Smoothing). A tip held at a limit
  follows the clamp, which adds a kink to a path that was noise. Raising the fingertip weight to 30 did not help and
  pushed sideways bend over the target. The bench asserts at most 5 % above the input.
- **Thumb axis step while straight** is 6.0° after Off and 6.2° after Smoothing against 5°; the unconstrained thumb steps
  51.3° and 26.0°. The metric carries the previous axis along the thumb's own swing and ignores the axis sign, because the
  axis of two near-parallel bones flips. The bench asserts at most a quarter of the input's step.
- **Cost** per hand per call through the stage is 0.044 to 0.055 ms mean across repeated runs on this PC (p95 0.06 to
  0.09 ms), so it sits at the plan's 0.05 ms for one call and passes or misses it with run-to-run noise. After Off a hand
  makes three calls per frame (the raw and the filtered joints at capture, and the shown joints at display; after
  Smoothing the capture call runs once), so about 0.13 to 0.17 ms per hand per frame after Off. The solver alone takes
  0.017 to 0.025 ms; the rest is the contract's input validation.

### Differences from the plan this was built on

- The Jacobian is analytic, from each joint's rotation axis, and the solve is 6 by 6, not a 9 by 4 system. The start is the
  angles measured in the incoming joints, which is the warm start without state, so a lost frame cannot leave a stale start.
- A hard stop 8° past the soft limits was added; soft limits alone left up to 0.13 % of DIP joints bent back past 20°.
- Side angles are part of the model (six angles per finger) so that **Finger hinge** can scale them.
- The thumb's rest direction and hinge axis are constants in palm coordinates, taken from the rig recording's medians.
- Gestures and the SDK's raw keypoints now carry the constrained joints when the layer is on. The SDK's prediction velocity
  uses the unconstrained previous joints so a clamp never reads as motion.
