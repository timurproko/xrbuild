## Context

- `controller-input` (draft, not merged) reads each tracked-pointer WebXR input source without a hand in
  `XrControllers.read` (`packages/runtime/src/webxr.ts`): a stable id, handedness, target ray and grip pose in the
  panel frame, and `xr-standard` gamepad inputs. `xr-controllers.ts` converts rays to the scene with
  `view.panel.pointToWorld` and draws one line and one hit disc per controller. Its spec says the runtime draws no
  controller models and fetches no assets; this change lifts that for the realistic setting.
- `headset-input-default` (draft, not merged) adds the manifest object `headset: { hands?, controllers? }`, the
  headset Build tab checkboxes, and stamps `globalThis.__APP_XR_INPUTS__ = { hands, controllers }` through the
  optional `xr` argument of `handPolicyDocument`; the runtime reads it with `headsetInputs()` in `hand-source.ts`.
- Headset packages (`stageResolvedInputs` in `packages/control-panel/src/package-staging.ts`) and publications
  (`publicationApp` in `panel.ts`, which calls `stagePackagerInputs`, which calls `stageResolvedInputs`) both copy
  the built app into a staging `app/` folder and stamp its `index.html`. The headset packager then receives that
  tree read-only and verifies its inventory: with Embed on it embeds it in the APK (`WebViewAssetLoader`, offline);
  with Embed off it opens the published route, whose files came from the same staging.
- The runtime package is vendored into every app (`copyAppRuntime`, `files: ["src","README.md"]`), so anything in
  `packages/runtime/src` reaches desktop and 3D-display apps.
- The open input-profile asset package (`@webxr-input-profiles/assets`, MIT) has, per profile, `profile.json`
  (components, `gamepadIndices`, `visualResponses`, `fallbackProfileIds`) and `left.glb`/`right.glb` with
  `_min`/`_max`/`_value` nodes per component. Its npm tarball is about 94 MB; the three chosen profiles weigh
  2,395,809 bytes together. Its licence file names the copyright holder with a word the core name guard bans, so
  the licence cannot be committed to a core path; it can only be copied from a fetched, verified copy at build time.
- three.js 0.170.0 (already the runtime's peer dependency) ships `GLTFLoader` and the input-profile
  `motion-controllers.module.js`. Its `XRControllerModelFactory` defaults to a CDN and needs the upstream folder
  layout plus `profilesList.json`; it is not used.

## Goals / Non-Goals

**Goals:** realistic controller models in headset sessions for the three chosen profiles, shipped unmodified with
their licence; offline in Embed, same-origin in published headset apps; no model bytes or loader cost in host
builds; buttons, trigger and thumbstick animate from gamepad values; a three-value app setting edited only for
headset apps; unknown controllers keep the simple ray.

**Non-Goals:** other profiles (no older-generation or generic fallback models: the generic model alone is 4 MB);
editing or re-texturing models; an in-headset toggle or a runtime API to switch modes; models for tracked hands; a
far hand ray; controller mapping schemas or a settings screen (separate work); models in browser previews of the
panel or in a rebuild from an exported source tree (both keep the simple ray, see Risks).

## Decisions

### D1. Where the files live: a headset-only core package plus a pinned, ignored fetch

- New private workspace package `packages/xr-controller-models` (`@xr-build/xr-controller-models`, no runtime
  dependency on it, not listed in `files` of the runtime, never vendored). Only the control panel imports it, and
  only when staging a headset (`webxr` target) build. Contents:
  - `models.lock.json`: `{ version: 1, package: "@webxr-input-profiles/assets", packageVersion: "1.0.20",
    profiles: [<three ids>], files: { "<relative path>": { size, sha256 } } }` for `LICENSE.md` and each profile's
    `profile.json`, `left.glb`, `right.glb`. This one data file is the only tracked place that spells the three
    registry ids (they are device identifiers the browser reports and must be matched literally; they pass
    `pnpm check:names`). Tests, specs, docs, commits and the runtime use made-up ids.
  - `src/stage.ts`: `controllerModelsRoot(core)` (`<core>/third_party/xr-controller-models`),
    `verifyControllerModels(root)` (every lock file present, size and SHA-256 equal; extra files ignored but never
    copied) and `stageControllerModels(root, destination, { signal })` (copies the locked files byte for byte, writes
    `manifest.json` and `NOTICE.md`, returns the written files with hashes for the staging inventory).
  - `src/notice.md` template: source package, version, "unmodified", "MIT License, see LICENSE.md", and the
    upstream statement that the licence grants no permission to use device-maker trademarks.
- Fetch: `tools/fetch-deps` gains an optional `include: string[]` on `archive` sources, passed to `tar` as member
  names (with `--strip-components=1`), so only the listed members are written. A new core source
  `xr-controller-models` downloads the npm registry tarball
  (`https://registry.npmjs.org/@webxr-input-profiles/assets/-/assets-1.0.20.tgz`), pinned by SHA-256 in
  `tools/fetch-deps/deps.lock.json` (the existing `--update-lock` flow), with `include` built from
  `models.lock.json` and `dest: "xr-controller-models"`. Run it as `pnpm fetch-deps --only xr-controller-models`;
  a plain `pnpm fetch-deps` also gets it. The download happens on a developer's machine before building, never at
  app run time and never from a CDN.
- Alternatives rejected: an npm dependency (every `pnpm install`, CI included, would pull the 94 MB tarball into
  the store); committing the files (the licence cannot be committed under the name guard, and binaries would bloat
  core history); the runtime `src` (vendored into every app); the headset packager plugin (it receives a read-only
  built tree and is not on the publication path, and the core may not branch on a plugin).

### D2. Staged layout in the built app

```text
xr-controllers/
  manifest.json            { version: 1, package, packageVersion, profiles: [{ id, path, fallbacks, hands: ["left","right"] }] }
  NOTICE.md                generated from the template
  LICENSE.md               upstream, byte for byte
  <id>/profile.json        upstream, byte for byte
  <id>/left.glb            upstream, byte for byte
  <id>/right.glb           upstream, byte for byte
```

`manifest.json` lists exactly the locked profiles in lock order; `fallbacks` is the profile's own
`fallbackProfileIds`, read from the verified `profile.json`; `path` is the relative folder. All paths are relative
and are refused if absolute, containing `..` or a URL scheme. The folder name `xr-controllers` is neutral and
fixed; the runtime and the stager share it as one constant.

### D3. The setting and how it reaches the built app

- Manifest: `headset.controllerModels?: 'realistic' | 'simple' | 'off'` inside the object from
  `headset-input-default`. Unset means `realistic`. `validateManifest` (`projects.ts`) rejects any other value with
  the field path. The panel stores only `simple` or `off` and removes the field for `realistic`, like the
  existing checkboxes. Listed with `headset` as personal app configuration in `embedded-source-refresh.ts`.
- Panel: the headset Build tab (the one with the Hands and Controllers checkboxes) gets a "Controller models"
  dropdown with Realistic, Simple ray and Off. It is shown only for `webxr`-target apps and disabled while
  Controllers is unchecked. Host apps never show it. Saves go through the existing manifest PUT.
- Stamp: `handPolicyDocument`'s `xr` argument gains `controllerModels`; the bounded script becomes
  `__APP_XR_INPUTS__ = { hands, controllers, controllerModels }`. Headset packages and publications of headset
  apps always stamp the resolved value. Browser previews stamp `simple` (no files are served there).
- Runtime: `headsetInputs()` returns `controllerModels`; an absent or invalid value gives `simple`, so a page
  without the stamp never fetches anything. No exported setter: the person in the headset cannot switch it.
- Meaning: `realistic` = model at the grip plus the ray and cursor from `controller-input`; `simple` = the ray and
  cursor only (today's behaviour of `controller-input`); `off` = no model and no ray line, but the hit cursor still
  shows where a controller acts. With `headset.controllers === false` none of this runs.

### D4. Staging hook and preparation

- `stageResolvedInputs` gets `options.xr` (from `headset-input-default`). When `xr.controllers !== false` and
  `xr.controllerModels === 'realistic'`, after copying the app and before inventory and the size report, it calls
  `stageControllerModels(controllerModelsRoot(repo), <folder>/app/xr-controllers)`. Its bytes are counted in the
  closure totals and the files join the managed `app/` inventory, so the existing APK asset verification covers
  them. A name clash with an app's own `xr-controllers/` folder stops the build with a clear message.
- Host builds (`buildTargetOf(m) !== 'webxr'`) never pass `xr`, so they never get the folder, also when an app's
  manifest carries a `headset` object.
- Preparation: before a headset package or publication with `realistic`, the panel runs `verifyControllerModels`.
  Missing or changed files stop the job before any work with: "Controller models are not fetched: run
  `pnpm fetch-deps --only xr-controller-models`, or set Controller models to Simple ray." No silent downgrade and
  no automatic download from the panel.
- Source export (`source-staging.ts`) does not copy the files: they are build output with their own licence, and
  an exported source rebuild stamps `simple`.

### D5. Runtime loader (`packages/runtime/src/xr-controller-models.ts`, neutral, no assets, no device names)

- Created by `xr-controllers.ts` only in a headset session with `controllerModels === 'realistic'`. Nothing is
  fetched or imported before the first tracked controller appears.
- `loadManifest()` fetches `new URL('xr-controllers/manifest.json', document.baseURI)` once per session
  (same-origin; in Embed this is the local asset origin). It validates the shape and the relative paths (D2).
  A failure logs one `[runtime]` warning and switches the session to `simple`.
- Code: `await import('three/examples/jsm/loaders/GLTFLoader.js')` and
  `await import('three/examples/jsm/libs/motion-controllers.module.js')`, lazy, so Vite emits them as a separate
  chunk that host apps never request. `XRControllerModelFactory` and `profilesList.json` are never used.
- Cache: one parsed glTF per profile and hand, `clone(true)` per controller; disposed (geometries, materials,
  textures) when the session ends.

### D6. Profile resolution with fallbacks

Pure function `resolveControllerProfile(sourceProfiles, manifest, handedness, failed = new Set())`, exported for
tests:

1. Walk `inputSource.profiles` in order (WebXR lists the device id first, then its fallbacks). The first id that is
   in the manifest, not in `failed`, and has a model for the source's handedness wins.
2. If loading the winner fails (fetch, parse or missing nodes for every component), add it to `failed`, then try
   that profile's own `fallbacks` that are in the manifest, then continue step 1.
3. Ids starting with `generic-` are never matched (none are staged). `handedness: 'none'` never matches.
4. Nothing left: return `null`; the controller keeps the simple ray. No warning per frame: one debug line per
   source.

A newer device id that is not staged but lists a staged profile among its fallbacks therefore gets the staged one;
an older controller whose list holds no staged id gets the ray.

### D7. Animation from gamepad values

- Per controller: `new MotionController(inputSourceLike, profileJson, assetUrl)` using the source's `handedness`,
  `profiles` and `gamepad`. Each XR frame, after `XrControllers.read`, call `updateFromGamepad()`.
- Apply visual responses (own ~30-line function, same rules as the reference factory): for each component's
  `visualResponses`, find `valueNode`, `minNode`, `maxNode` by name once after load; `transform` responses slerp the
  quaternion and lerp the position between min and max by `value`; `visibility` responses set `visible`. Missing
  nodes are skipped with one warning per profile and response.
- Without an `xr-standard` gamepad the model is shown at rest.

### D8. Placement and visibility

- `XrControllers.read` state gains `profiles` and the `gamepad` reference if `controller-input` does not already
  expose them. The model group is placed at the grip pose converted to the scene the same way as the ray, and is
  not pickable (`raycast` is a no-op), so it never takes UI targets.
- Hidden when: the setting is not `realistic`; the controller has no grip pose this frame; any hand is tracked in
  this frame (all controller models hide; they reappear when no hand is tracked); the profile resolves to `null`.
  Removed when the source leaves. The ray and cursor keep the `controller-input` rules, except `off` hides the line.

## Size impact

- Realistic headset build: +2,395,809 bytes of model and profile files plus about 3 KB of notice and manifest, in
  the built app, the Embed APK (embedded PNG textures barely compress) and the published headset site.
- Every app build (runtime is shared): one lazy chunk with `GLTFLoader` and `motion-controllers` (about 124 KB of
  source, roughly 60 KB minified) emitted but never requested outside a realistic headset session. Host builds
  get no model files.
- Developer machine: one 94 MB download into the pnpm-independent fetch cache and 2.4 MB extracted. Repository:
  no binary files; one lock data file and one pinned source.

## Risks / Trade-offs

- [Dependency on unmerged work] -> implementation starts only after `controller-input` and
  `headset-input-default` are merged; the first task rebases and adds the MODIFIED delta for `controller-input`.
- [Registry ids spell device makers] -> they live only in `models.lock.json` as literal identifiers and pass the
  name guard; prose everywhere else describes roles. The maintainer confirms this at plan approval.
- [Licence holder name is banned in core paths] -> the licence is never committed; it is copied verbatim from the
  verified fetch into build output. The delivery leak gate checks build-tool markers and paths, not these words;
  a test runs the gate over a staged fixture tree.
- [Embed WebView may lack WebXR] -> still open from earlier work; the models only appear where a session runs.
- [Upstream node names differ between profiles] -> D7 skips missing nodes; a test per real profile runs where the
  files are fetched.
- [CI has no fetched files] -> CI uses tiny fixture models with made-up ids; the real-lock test is skipped with a
  stated reason when `third_party/xr-controller-models` is absent.
- [Browser preview and exported-source rebuilds show only the ray] -> stated in docs; previews can serve the files
  later if wanted.

## Migration Plan

Additive. Existing headset apps get `realistic` by default and need the one fetch before their next headset build;
the build says so. Host apps are unchanged. Rollback: set Simple ray, or revert; no stored data changes.
