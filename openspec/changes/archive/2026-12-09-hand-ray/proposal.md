## Why

In a WebXR headset session a tracked hand reaches the UI library (`@app/runtime/ui`) only by touch: poke with the
index fingertip, and pinch or grab near a control. A control the user cannot reach, such as one on a panel moved
farther away with the controller `move-panel` action, cannot be used with hands at all. A headset already gives each
tracked hand a system target ray (`targetRaySpace`), which this runtime ignores.

## What Changes

- A new headset setting, **Hand ray**, off by default, sits next to the Hands and Controllers settings in an app's
  `headset` object (`"headset": { "handRay": true }`) and in the headset Build tab. Headset pages stamp it into the
  declared XR inputs; the runtime exposes it as `runtime.xrInputs.handRay`. With the setting off nothing changes:
  direct poke, pinch and grab stay the only hand input.
- With the setting on, each tracked hand with a target ray pose is a ray pointer in the `Interactor`, the same kind
  of pointer a controller is: the ray hovers the nearest free target, a pinch presses and drags it, and releasing the
  pinch releases it. Its events carry the new source `hand-ray`.
- Direct touch always wins. A hand's ray switches off while its index fingertip or pinch point is within 0.10 m of an
  enabled control, or while the hand hovers or holds a control directly, and comes back only after the hand stays
  beyond 0.13 m for 0.15 s. A pinch that started with the ray off never becomes a ray press. A hold the ray took
  continues until the pinch opens, even if the hand comes near.
- A pointing hand shows the same simple drawn ray and hit cursor as a controller; a suppressed ray is hidden.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: tracked hands may point at far controls with their target ray when the app turns the hand ray on,
  and direct touch takes precedence over that ray.
- `platform-targets`: the headset input settings gain Hand ray, off by default.

## Impact

- `packages/control-panel`: `projects.ts` (manifest type and validation), `hand-policy-document.ts` (stamped
  inputs), `ui/shared/models/headset-inputs.js` and `ui/pages/app.js` (Build tab checkbox), headset input tests.
- `packages/runtime`: `hand-source.ts` (declared inputs), `webxr.ts` (hand target ray pose), the XR wiring that the
  controller-input change adds, `interaction/core/interactor.ts` and `targets.ts` (near-distance query and the
  `hand-ray` source), UI controls that test for ray sources, fake-session and interaction tests.
- Docs: `packages/runtime/README.md`, `packages/ui-kit/README.md`, `embedded/plugins/platform-headset/README.md`.
- Depends on the `headset-input-default` change (the `headset` setting and the declared XR inputs) and on the
  `controller-input` change (ray pointers in the `Interactor`, the XR controller wiring and the drawn ray and
  cursor). Implementation starts after both are on the default branch.
