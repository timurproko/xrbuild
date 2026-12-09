## Why

Controller input (`controller-input`, merged) gives every tracked controller of a headset session a drawn ray and a
hit cursor, but nothing shows the controller itself. People in the headset expect to see the controller they hold,
with its buttons, trigger and thumbstick moving as they press them. The open WebXR input-profile asset package
(MIT) already has suitable glTF models with per-input animation nodes. Shipping them must not weigh down desktop
and 3D-display apps, must not fetch anything from a CDN at run time and must work offline in the Embed package.

## What Changes

- Three controller profiles of the open input-profile asset package, version 1.0.20, are vendored unmodified (about
  2.4 MB) with the upstream licence into the committed, verified area from `vendored-material`, as package
  `third_party/controller-profiles/`, written only by `pnpm vendored add` from the pinned public registry archive.
  No name-guard exception, own lock, own `.gitattributes` rule or re-vendor script is needed: the area's manifest,
  guard and upstream check cover them.
- Apps get the headset setting `headset.controllerModels`: `realistic` (default), `simple` or `off`, edited in the
  headset Build tab only, stamped into headset pages in `__APP_XR_INPUTS__` next to hands, controllers and hand
  ray. There is no run-time switch in the headset.
- Headset packages and publications of headset apps carry `xr-controllers/` in the built app only when the setting
  is `realistic`, copied through `stageVendored` with the licence and a generated notice, plus our own
  `manifest.json`. Host builds never carry it. The vendored runtime contains no model file and no device name.
- The runtime resolves each tracked controller's WebXR profile list against the staged manifest, loads the glTF
  lazily with three.js's own loader and the input-profile `MotionController`, places it at the grip pose, animates
  it from gamepad values and hides it while hands are tracked. Unknown controllers and any load failure keep the
  simple ray from `controller-input`; `off` hides the ray line and keeps the cursor.

## Capabilities

### New Capabilities

- `controller-models`: the headset controller-model setting, the vendored and staged model files with their
  licence, offline loading, profile resolution with fallbacks, gamepad animation and visibility rules.

### Modified Capabilities

- `controller-input`: the requirement "Controllers show a ray and a hit cursor" (which says the runtime draws no
  controller models and fetches no assets) allows models from the app's own files when the setting asks, and lets
  `off` hide the line.

## Impact

- New: `third_party/controller-profiles/` (written by `pnpm vendored add`).
- `packages/control-panel/src/controller-models.ts` (new stager), `projects.ts` (manifest field and
  `headsetInputsOf`), `hand-policy-document.ts` (stamp field), `package-staging.ts` (staging hook), `ui/app.js`
  headset Build tab, tests.
- `packages/runtime/src/xr-controller-models.ts` (new), `webxr.ts` (gamepad values in the controller state),
  `xr-controller-rays.ts`, `hand-source.ts`, `index.ts`, tests; a workspace that vendors the runtime refreshes
  those source files.
- Docs: runtime README, headset packager README, new `docs/controller-models.md`.
- Depends on `controller-input`, `headset-input-default` and `third-party-vendored`, all merged; no other
  prerequisite remains.
