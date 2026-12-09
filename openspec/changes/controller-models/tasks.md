## 1. Pinned controller model files and their headset-only stager

- [ ] 1.1 After `controller-input` and `headset-input-default` are merged, rebase and add the MODIFIED delta of the `controller-input` requirement "Controllers show a ray and a hit cursor" so models are allowed when the setting asks
- [ ] 1.2 `tools/fetch-deps`: optional `include` member list for `archive` sources; fetch-deps tests for include filtering and for a missing member
- [ ] 1.3 New pinned core source `xr-controller-models` (npm registry tarball 1.0.20, SHA-256 in `deps.lock.json`, `include` from `models.lock.json`)
- [ ] 1.4 `packages/xr-controller-models`: `models.lock.json`, notice template, `controllerModelsRoot`, `verifyControllerModels`, `stageControllerModels` writing `manifest.json`, `NOTICE.md` and byte-identical files with relative-path checks
- [ ] 1.5 Package tests with fixture models under made-up ids: verify missing, changed and extra files; staged bytes equal the source; manifest fallbacks equal each `profile.json`; a real-lock test that runs when the fetched files exist and is skipped with a reason otherwise

## 2. Headset controller-model setting

- [ ] 2.1 `headset.controllerModels` in the manifest type and `validateManifest`, listed with `headset` in `embedded-source-refresh.ts`
- [ ] 2.2 `handPolicyDocument` stamps `controllerModels` in `__APP_XR_INPUTS__`; previews stamp `simple`; `headsetInputs()` returns it with `simple` for absent or invalid values
- [ ] 2.3 Headset Build tab: Controller models dropdown (Realistic, Simple ray, Off), headset apps only, disabled while Controllers is unchecked, stores only non-default values
- [ ] 2.4 Tests: validation, stamp contents, runtime default without a stamp, panel browser test for visibility, disabling and saved values

## 3. Headset packages and publications carry the models

- [ ] 3.1 `stageResolvedInputs` stages `app/xr-controllers/` for headset builds with `realistic`, counted in the closure totals and inventory; a clash with an app's own folder stops the build
- [ ] 3.2 Preparation check before realistic headset packages and publications: missing or changed files stop the job with the fetch command and the Simple ray alternative
- [ ] 3.3 Tests: realistic headset package and publication staging contain the models with locked hashes; simple, off and host builds contain none; the staged tree passes the delivery leak gate; no output file contains a CDN host or `profilesList.json`

## 4. Runtime profile resolution and lazy loading

- [ ] 4.1 `xr-controller-models.ts`: manifest fetch relative to the page with shape and path checks, lazy imports of three.js `GLTFLoader` and `motion-controllers`, per-profile-and-hand cache with disposal at session end
- [ ] 4.2 `resolveControllerProfile` with the D6 order, failed-set retries through the profile's own fallbacks, generic ids and `none` handedness never matched
- [ ] 4.3 Tests with made-up ids: device id staged, newer unstaged id falling back, unknown and generic-only lists, missing hand, failed load retrying a fallback, manifest 404 giving one warning and the ray, nothing fetched before a controller appears

## 5. Models follow the grip and animate

- [ ] 5.1 `XrControllers.read` exposes `profiles` and the gamepad if not already; `xr-controllers.ts` creates, places and removes models at the grip pose and keeps them out of picking
- [ ] 5.2 Visual responses applied each frame from `MotionController.updateFromGamepad()`; missing nodes skipped with one warning
- [ ] 5.3 Visibility: hidden when not realistic, without a grip pose, or while any hand is tracked; `off` hides the ray line and keeps the cursor
- [ ] 5.4 Fake-session tests: trigger and thumbstick move their nodes, hand tracking hides and restores models, `off` still clicks a Button, a ray passes through a model to its target

## 6. Documentation

- [ ] 6.1 Runtime README and the headset packager README describe the setting, the three modes, offline loading and the fallback to the ray
- [ ] 6.2 `docs/controller-models.md`: the fetch command, the pinned version and licence, what is shipped, the size impact and how to update the pin
