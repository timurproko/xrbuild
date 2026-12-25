## 1. Headset apps carry a Hand ray setting

- [x] 1.1 Add `handRay` to `HeadsetSettings` and manifest validation in `projects.ts`, off unless `true`, and stamp it in the declared XR inputs in `hand-policy-document.ts`.
- [x] 1.2 Add the Hand ray checkbox to the headset Build tab (`ui/shared/models/headset-inputs.js`, `ui/pages/app.js`): unchecked by default, stores `true` only, disabled while Hands is off.
- [x] 1.3 Read `handRay` in the runtime's `headsetInputs` (on only with hands on and a declared `true`) and expose it as `runtime.xrInputs.handRay`.
- [x] 1.4 Tests in `packages/control-panel/test/headset-input*.test.ts` and `packages/runtime/test/runtime-webxr.test.ts`: default off, stored and stamped when on, validation refuses a non-boolean, disabled with hands off, host pages carry none.

## 2. A tracked hand points and pinches far controls

- [x] 2.1 Return each hand source's target ray pose in the panel frame from `XrHands.read` when the setting is on.
- [x] 2.2 Add the `hand-ray` event source, include it in `isRaySource`, `sourceOf` and the control payload types.
- [x] 2.3 Feed each pointing hand as a ray pointer: pinch edge presses poke and pinch targets with the previous frame's ray, pinch release releases, a lost or replaced hand leaves with `lost`.
- [x] 2.4 Fake-session tests: setting off gives no ray pointer; a far Button clicks with source `hand-ray`; a far Slider drags while pinched; a lost hand ends its hold; a hand ray and a controller hold different targets.

## 3. Direct touch takes precedence over the hand ray

- [x] 3.1 Add `Interactor.directDistance(hand)` and skip a hand's direct candidates while its ray holds a target.
- [x] 3.2 Apply the near rule per hand: off at 0.10 m or on any direct hover or hold, back on beyond 0.13 m after 0.15 s, no press from a pinch held across the switch, the ray's own hold kept until the pinch opens.
- [x] 3.3 Tests: a fingertip within 0.10 m hides the ray and pokes the Button with no `hand-ray` events; at 0.12 m the ray stays off; beyond 0.13 m it returns after 0.15 s; a pinch begun near and carried away does not press; a ray drag continues as the hand comes near.

## 4. A pointing hand shows a ray and a hit cursor

- [x] 4.1 Draw the controller line and hit disc for each pointing hand, keyed by its pointer id, hidden while suppressed, lost or untracked.
- [x] 4.2 Tests: the line ends at the hit, and it is hidden while the ray is suppressed.

## 5. Docs describe the hand ray

- [x] 5.1 Describe the Hand ray setting, its default and the arbitration rule in `packages/runtime/README.md`, `packages/ui-kit/README.md` (the UI controls guide) and `embedded/plugins/platform-headset/README.md`.
