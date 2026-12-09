Implementation starts only after `controller-input` and `headset-input-default` are merged: rebase first.

## 1. Narrow name-guard exception for vendored files

- [ ] 1.1 `tools/name-guard/vendored.json` and `readVendored()`; `checkFile` skips contents only for an exact listed path with matching SHA-256 (working file for `check`, staged blob for `--staged`); stale entries fail `check`; `hookDecision` passes no exception
- [ ] 1.2 Name-guard tests: listed unmodified file passes, edited bytes are reported, banned path still reported, stale entry fails, editor hook refuses
- [ ] 1.3 `docs/confidentiality.md` states the exception: third-party files shipped unmodified, exact path and hash, contents only, reviewed like code

## 2. Committed controller models and their headset-only stager

- [ ] 2.1 `packages/xr-controller-models`: `vendor/` with the upstream licence and three profiles in neutral folders, byte for byte from 1.0.20; `vendor.lock.json` with version, tarball integrity, sizes and SHA-256; `NOTICE.md`; `.gitattributes` `-text` rule for `vendor/**`; the licence entry in `vendored.json`
- [ ] 2.2 `scripts/revendor.mjs`: from a downloaded tarball, copy the profiles found by `profileId` and the licence, rewrite the lock and the guard entry
- [ ] 2.3 `stageControllerModels` writing `manifest.json` from the committed `profile.json` files, `NOTICE.md`, `LICENSE.md` and byte-identical files, with relative-path checks
- [ ] 2.4 Package tests on the real files: every file under `vendor/` matches the lock and nothing else is there; staged bytes equal the committed ones; manifest ids and fallbacks equal each `profile.json`; every visual response of every profile finds its nodes in the GLB

## 3. Headset controller-model setting

- [ ] 3.1 `headset.controllerModels` in the manifest type and `validateManifest`, listed with `headset` in `embedded-source-refresh.ts`
- [ ] 3.2 `handPolicyDocument` stamps `controllerModels` in `__APP_XR_INPUTS__`; previews stamp `simple`; `headsetInputs()` returns it with `simple` for absent or invalid values
- [ ] 3.3 Headset Build tab: Controller models dropdown (Realistic, Simple ray, Off), headset apps only, disabled while Controllers is unchecked, stores only non-default values
- [ ] 3.4 Tests: validation, stamp contents, runtime default without a stamp, panel browser test for visibility, disabling and saved values

## 4. Headset packages and publications carry the models

- [ ] 4.1 `stageResolvedInputs` stages `app/xr-controllers/` for headset builds with `realistic`, counted in the closure totals and inventory; a clash with an app's own folder stops the build
- [ ] 4.2 Tests: realistic headset package and publication staging contain the models with locked hashes; simple, off and host builds contain none; the staged tree passes the delivery leak gate; no output file contains a CDN host or `profilesList.json`

## 5. Runtime profile resolution and lazy loading

- [ ] 5.1 `xr-controller-models.ts`: manifest fetch relative to the page with shape and path checks, lazy imports of three.js `GLTFLoader` and `motion-controllers`, per-profile-and-hand cache with disposal at session end
- [ ] 5.2 `resolveControllerProfile` with the D7 order, failed-set retries through the profile's own fallbacks, generic ids and `none` handedness never matched
- [ ] 5.3 Tests with made-up ids, plus the real chains built from the committed `profile.json` files: device id staged, newer unstaged id falling back, unknown and generic-only lists, missing hand, failed load retrying a fallback, manifest 404 giving one warning and the ray, nothing fetched before a controller appears

## 6. Models follow the grip and animate

- [ ] 6.1 Add the MODIFIED delta of the `controller-input` requirement "Controllers show a ray and a hit cursor" so models are allowed when the setting asks
- [ ] 6.2 `XrControllers.read` exposes `profiles` and the gamepad if not already; `xr-controllers.ts` creates, places and removes models at the grip pose and keeps them out of picking
- [ ] 6.3 Visual responses applied each frame from `MotionController.updateFromGamepad()`; missing nodes skipped with one warning
- [ ] 6.4 Visibility: hidden when not realistic, without a grip pose, or while any hand is tracked; `off` hides the ray line and keeps the cursor
- [ ] 6.5 Fake-session tests: trigger and thumbstick move their nodes, hand tracking hides and restores models, `off` still clicks a Button, a ray passes through a model to its target

## 7. Documentation

- [ ] 7.1 Runtime README and the headset packager README describe the setting, the three modes, offline loading and the fallback to the ray
- [ ] 7.2 `docs/controller-models.md`: the pinned version and licence, the committed files, the name-guard exception, the size impact and how to update the pin with `revendor.mjs`
