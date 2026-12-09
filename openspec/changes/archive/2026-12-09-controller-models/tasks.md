Prerequisites `controller-input`, `headset-input-default` and `third-party-vendored` are merged; rebase on the
default branch before starting.

## 1. Vendored controller profiles and their headset stager

- [x] 1.1 `pnpm vendored add controller-profiles` from the pinned 1.0.20 registry archive with `--root package/`, the three chosen profile folders and `LICENSE.md`; commit only what the tool wrote; `pnpm vendored verify` and `verify --upstream controller-profiles` pass
- [x] 1.2 `packages/control-panel/src/controller-models.ts`: folder and package constants, `stageControllerModels(appFolder, { repo })` calling `stageVendored` and writing `manifest.json` from the staged `profile.json` files, with relative-path checks
- [x] 1.3 Tests on the real package: staged bytes equal the manifest hashes, licence and notice present, manifest ids, fallbacks and hands equal each `profile.json`, every visual response of every profile finds its nodes in the GLB except the left menu button (no upstream nodes), the leak gate accepts the staged tree

## 2. Headset controller-model setting

- [x] 2.1 `headset.controllerModels` in the manifest type, `validateManifest` and `headsetInputsOf`
- [x] 2.2 `XrInputs.controllerModels` validated and stamped by `handPolicyDocument`; previews carry no stamp and exported source stamps `simple`; runtime `headsetInputs()` returns it with `simple` for absent or invalid values
- [x] 2.3 Headset Build tab: Controller models dropdown (Realistic, Simple ray, Off), headset apps only, disabled while Controllers is unchecked, stores only non-default values
- [x] 2.4 Tests: validation, stamp contents, runtime default without a stamp, panel browser test for visibility, disabling and saved values

## 3. Headset packages and publications carry the models

- [x] 3.1 `stageResolvedInputs` calls `stageControllerModels` for headset inputs with controllers on and `realistic`, logged with its size and listed in the `app/` inventory; a clash with an app's own folder stops the build
- [x] 3.2 Tests: realistic headset package and publication staging contain the models with manifest hashes; simple, off and host builds contain none; no output file contains a CDN host or a remote profile-list request

## 4. Runtime profile resolution and lazy loading

- [x] 4.1 `xr-controller-models.ts`: manifest fetch relative to the page with shape and path checks, lazy import of three.js `GLTFLoader`, visual responses applied by our own small function (no remote profile-list code), per-profile-and-hand cache with disposal at session end
- [x] 4.2 `resolveControllerProfile` with the D6 order, failed-set retries through the profile's own fallbacks, generic ids and `none` handedness never matched
- [x] 4.3 Tests with made-up ids, plus real chains built from the vendored `profile.json` files: staged device id, unstaged newer id falling back, unknown and generic-only lists, missing hand, failed load retrying a fallback, manifest 404 giving one warning and the ray, nothing fetched before a controller appears

## 5. Models follow the grip and animate

- [x] 5.1 `XrControllerState.gamepad` snapshot from `XrControllers.read`; `index.ts` creates the models group only in realistic headset sessions
- [x] 5.2 Models placed at the grip pose each frame, not pickable, removed when the source leaves; visual responses applied from the gamepad snapshot, missing nodes skipped with one warning
- [x] 5.3 Visibility: hidden when not realistic, without a grip pose, or while any hand is tracked; `ControllerRays` draws no beam with `off` and keeps the cursor
- [x] 5.4 Fake-session tests: trigger and thumbstick move their nodes, hand tracking hides and restores models, `off` still clicks a Button, a ray passes through a model to its target

## 6. Documentation

- [x] 6.1 Runtime README and the headset packager README describe the setting, the three modes, offline loading and the fallback to the ray
- [x] 6.2 `docs/controller-models.md`: the vendored package by id, its pinned version and licence, the staged layout, the size impact and how to update the pin with `pnpm vendored update`
