## Why

Controller input (change `controller-input`) gives every tracked controller of a headset session a drawn ray and a
hit cursor, but nothing shows the controller itself. People in the headset expect to see the controller they hold,
with its buttons, trigger and thumbstick moving as they press them. The open WebXR input-profile asset package
(MIT) already has suitable glTF models with per-input animation nodes. Shipping them must not weigh down desktop
and 3D-display apps, must not fetch anything from a CDN at run time and must work offline in the Embed package.

## What Changes

- A new headset-only core package, `packages/xr-controller-models`, owns three pinned controller profiles of the
  open input-profile asset package, version 1.0.20. Their files are never committed: an explicit, hash-pinned fetch
  (`pnpm fetch-deps`, new `include` filter for archives) extracts only those profiles and the licence into the
  ignored core `third_party/xr-controller-models/`. The package verifies every file against its own lock and stages
  them byte for byte, with the upstream MIT licence and a neutral notice.
- Apps get the headset setting `headset.controllerModels`: `realistic` (default), `simple` or `off`, edited in the
  headset Build tab only, stamped into headset pages next to the hands and controllers settings. There is no
  run-time switch in the headset.
- Headset packages and publications of headset apps carry `xr-controllers/` in the built app only when the setting
  is `realistic`; host builds never carry it. The vendored runtime contains no model file and no device name.
- The runtime resolves each tracked controller's WebXR profile list against the staged manifest, loads the glTF
  lazily with three.js's own loader and the input-profile `MotionController`, places it at the grip pose, animates
  it from gamepad values and hides it while hands are tracked. Unknown controllers and any load failure keep the
  simple ray from `controller-input`.

## Capabilities

### New Capabilities

- `controller-models`: the headset controller-model setting, the pinned and staged model files with their licence,
  offline loading, profile resolution with fallbacks, gamepad animation and visibility rules.

### Modified Capabilities

None now. After `controller-input` is finalized, its requirement "Controllers show a ray and a hit cursor" (which
says the runtime draws no controller models) is modified in this change to allow models when the setting asks.

## Impact

- New: `packages/xr-controller-models/` (stager, lock, notice template, tests).
- `tools/fetch-deps/` (archive `include` filter, one new pinned source), `.gitignore` unchanged (`third_party/` is
  already ignored).
- `packages/control-panel/src/projects.ts` (manifest field), `package-staging.ts` (staging hook),
  `hand-policy-document.ts` (stamp field), `panel.ts` (preparation check), `ui/app.js` headset Build tab, tests.
- `packages/runtime/src/xr-controller-models.ts` (new), `xr-controllers.ts` and `hand-source.ts` from the earlier
  changes, tests; a workspace that vendors the runtime refreshes those source files.
- Docs: runtime README, headset packager README, `docs/hands.md` or a new `docs/controller-models.md`.
- Depends on `controller-input` (controller reading, grip pose, ray) and `headset-input-default` (the `headset`
  manifest object and the `__APP_XR_INPUTS__` stamp); implementation starts after both are merged.
