## Context

A tracked hand reaches UI controls only through the `Interactor`'s proximity rules: poke uses fingertip depth
against a control surface (hover within `hoverDistance` 0.05 m, kept until `hoverRelease` 0.065 m), pinch and grab
need the pinch point within `pinchRadius` or `grabRadius` (0.05 m) of the target. The `headset-input-default`
change adds an app `headset` setting (`hands`, `controllers`, each on unless `false`) that headset builds stamp into
the page as declared XR inputs, read by the runtime as `runtime.xrInputs`. The `controller-input` change turns the
`Interactor`'s single mouse ray into any number of ray pointers (`rayMove`, `rayDown`, `rayUp`, `rayLeave`, ids
below `-1`), reads tracked controllers in the session, and draws a line and hit disc per controller. A WebXR hand
input source also has a `targetRaySpace`: the headset's system ray for that hand, stabilised by the system.

## Goals / Non-Goals

**Goals:** a hand can press, drag and release controls out of reach with its target ray and a pinch; the feature is
an app setting, off by default; direct touch is never disturbed by the ray; the ray looks like a controller's.

**Non-Goals:** a ray for hosted (non-WebXR) hand providers; changing direct poke, pinch or grab; grab or volume
targets taken by the ray with a fist; thumbstick-like stepping from hands; a run-time API to toggle the ray; an
on-device tuning pass of the thresholds (a manual follow-up).

## Decisions

### D1. The setting

`Manifest.headset` gains `handRay?: boolean`. Unlike `hands` and `controllers` it is off unless set: only `true`
turns it on, and the Build tab stores `true` when checked and removes the key when unchecked (an empty `headset`
object is removed, as today). Validation accepts `handRay` as a third key that must be a boolean. The headset Build
tab shows a third checkbox, **Hand ray**, unchecked by default and disabled while Hands is unchecked. The stamped
declaration becomes `{ hands, controllers, handRay }`; `handPolicyDocument` validates the third boolean. In the
runtime, `headsetInputs` returns `handRay: hands && declared.handRay === true`, so a page without a declaration
(host and Browser pages) and a headset page with hands off never point with hands.

### D2. Reading the hand ray

`XrHands.read` additionally returns, per hand source, its `targetRaySpace` pose in the panel frame (origin and
direction), or none when the pose is missing or the setting is off. The XR wiring added by `controller-input`
converts it to the scene ray the same way as a controller's. Press edges come from the SDK's own `pinching` state of
that hand (the same detector and release grace as direct pinch), not from the source's `select` events, so one pinch
is never counted twice and the replay and synthetic hand paths behave the same.

### D3. A hand ray is a ray pointer

Each pointing hand gets a ray pointer id from the same allocator as controllers (negative, below `-1`, never reused
within a session) and source `hand-ray`. `TargetEvent.source` gains `hand-ray`; `isRaySource` includes it, so Slider,
Dial and Trackball drag along it, `sourceOf` reports it and `rayOver` lights hover for it. A pinch edge with the ray on
calls `rayDown(id, ray, { kinds: ['poke', 'pinch'] })`: Buttons, Switches, Segmented, Slider and Dial handles; grab
and volume targets stay direct-only. Releasing the pinch calls `rayUp`. A hand that is lost or replaced by a
controller calls `rayLeave`, which ends a hold with reason `lost`. The press uses the ray of the previous frame, so
the small ray shift as the fingers close does not move the press off a small control.

### D4. Arbitration between the ray and direct touch

Per hand and frame, before the ray pointer is fed:

- `near` = the smallest distance, in metres, from the hand's index fingertip or pinch point to any enabled target the
  hand could take directly (outside an active modal excluded): for poke targets the distance to the surface
  rectangle, for pinch and grab targets the distance to the centre minus the engage radius, for volume targets the
  distance to the sphere. A new `Interactor.directDistance(hand)` computes it with the geometry `candidate()` uses.
- The ray turns **off** when `near <= 0.10 m`, or when the hand hovers or holds any target directly.
- The ray turns back **on** only when `near > 0.13 m` and no direct hover or hold, continuously for 0.15 s.
- Turning off while the ray only hovers calls `rayLeave` (hover and cursor end, no event beyond hover end).
- While the ray holds a target (its pinch began with the ray on), the ray stays on until the pinch opens, whatever
  `near` is, and the `Interactor` skips that hand's direct candidates, so the hand cannot poke or pinch something
  else meanwhile.
- A pinch held when the ray turns on does not press: the ray presses only on a pinch edge that happens with the ray
  on.

The thresholds live in one exported constant object (`HAND_RAY = { nearM: 0.10, farM: 0.13, resumeS: 0.15 }`,
`xr-hand-rays.ts`). 0.10 m is twice the direct hover and engage reach (0.05 m), so the ray disappears before the hand
can hover a control, and the 0.03 m gap plus the delay stop flicker at the edge.

### D5. Visuals

The pointing hand uses the controller's line and hit disc from `controller-input`, keyed by the pointer id, ending
at the hit or at the fixed length. A suppressed, lost or untracked hand ray hides both.

## Risks / Trade-offs

- [The ray shifts as the fingers pinch] -> the press uses the previous frame's ray (D3), and the system ray is
  already stabilised; tuning on a device is a follow-up.
- [Thresholds feel wrong on a device] -> one exported constant object; the on-device check may change the numbers
  without changing the rule.
- [Hand ray and direct pinch both claim one pinch] -> D4: while the ray is on the hand cannot hover directly
  (otherwise the ray is off), and while the ray holds, direct candidates are skipped.
- [Headset `select` events from hands double the press] -> ignored for hand sources (D2).
- [Depends on two open changes] -> the plan names their APIs; implementation is rebased on the default branch once
  both are merged, and any API rename there is followed here.

## Migration Plan

Additive and off by default. Apps that do not set `headset.handRay` behave exactly as before. Code that switches
exhaustively on `EventSource` sees one more member, `hand-ray`.
