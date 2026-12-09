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
- The open input-profile asset package (`@webxr-input-profiles/assets` 1.0.20, MIT) has, per profile,
  `profile.json` (`profileId`, components, `gamepadIndices`, `visualResponses`, `fallbackProfileIds`) and
  `left.glb`/`right.glb` with `_min`/`_max`/`_value` nodes per component. The three chosen profiles weigh
  2,395,809 bytes together.
- The name guard (`tools/name-guard/name-guard.mjs`) checks every tracked path and every non-binary file's text
  outside `.xrbuild/` against hashed banned names, in CI, in the pre-commit hook (`--staged`) and in the editor
  hook. Binary files (the GLBs) are skipped already. The upstream `LICENSE.md` contains one banned word in its
  copyright line; the three `profile.json` files and the paths pass. There is no exception mechanism today.
- The core checkout uses `core.autocrlf=true` on Windows; `.gitattributes` has no rule for these files, so text
  files would be rewritten with CRLF in a working copy and stop matching their recorded hashes.
- three.js 0.170.0 (already the runtime's peer dependency) ships `GLTFLoader` and the input-profile
  `motion-controllers.module.js`. Its `XRControllerModelFactory` defaults to a CDN and needs the upstream folder
  layout plus `profilesList.json`; it is not used.

## Goals / Non-Goals

**Goals:** realistic controller models in headset sessions for the three chosen profiles, committed and shipped
unmodified with their licence; offline in Embed, same-origin in published headset apps; no model bytes or loader
cost in host builds; buttons, trigger and thumbstick animate from gamepad values; a three-value app setting edited
only for headset apps; unknown controllers keep the simple ray; the narrowest possible name-guard exception.

**Non-Goals:** other profiles (no older-generation or generic fallback models: the generic model alone is 4 MB);
editing or re-texturing models; an in-headset toggle or a runtime API to switch modes; models for tracked hands; a
far hand ray; controller mapping schemas or a settings screen (separate work); a general allowlist in the name
guard; models in browser previews of the panel or in a rebuild from an exported source tree (both keep the simple
ray, see Risks).

## Decisions

### D1. The files are committed in a headset-only core package

New private workspace package `packages/xr-controller-models` (`@xr-build/xr-controller-models`). The runtime does
not depend on it and does not list it in `files`; it is never vendored into apps. Only the control panel imports
it, and only when staging a headset (`webxr` target) build. Layout:

```text
packages/xr-controller-models/
  package.json
  vendor/
    LICENSE.md               upstream, byte for byte
    profile-1/profile.json   upstream, byte for byte (one folder per profile, lock order)
    profile-1/left.glb
    profile-1/right.glb
    profile-2/...
    profile-3/...
  vendor.lock.json           { version: 1, package: "@webxr-input-profiles/assets", packageVersion: "1.0.20",
                               integrity: "<npm sha512 of the tarball>",
                               files: { "<path under vendor/>": { size, sha256 } } }
  NOTICE.md                  our text: source package and version, unmodified, MIT (see LICENSE.md), and the
                             upstream statement that the licence grants no right to device makers' trademarks
  src/stage.ts               stageControllerModels(destination, { signal })
  scripts/revendor.mjs       manual: re-vendor from a downloaded tarball, rewrite vendor.lock.json and the guard list
  test/
```

- Folder names are neutral (`profile-1` ...). The device-maker registry ids appear only inside the upstream
  `profile.json` bytes (they pass the guard). Our own files, tests, specs and docs spell no id: tests read ids from
  the committed `profile.json` files.
- `.gitattributes` gets `packages/xr-controller-models/vendor/** -text` so no checkout or commit converts line
  endings; the bytes stay equal to the recorded hashes on every machine.
- Pin and provenance: `vendor.lock.json` records the upstream version and tarball integrity and each file's size
  and SHA-256. A test checks that every committed file under `vendor/` is listed with matching size and hash and
  that nothing else is there. Updating the pin is a manual, reviewed step: run `scripts/revendor.mjs <tarball>` on
  a downloaded tarball, which copies the three profiles (found by `profileId`) and the licence, rewrites the lock
  and the guard list (D2), and the result is committed in one pull request.
- No download happens during install, build or run. CI tests run against the real committed files.
- Alternatives rejected: the runtime `src` (vendored into every app); the headset packager plugin (it receives a
  read-only built tree, is not on the publication path, and the core may not branch on a plugin); a fetch at build
  time (decided against: extra 94 MB download per machine and a failure mode when files are absent).

### D2. Name-guard exception: exact path plus exact hash, contents only

- New tracked file `tools/name-guard/vendored.json`:
  `{ "version": 1, "files": [{ "path": "packages/xr-controller-models/vendor/LICENSE.md", "sha256": "<hex>",
  "reason": "upstream MIT licence of a vendored package, shipped unmodified" }] }`. It lists only files that
  actually contain a banned word; today exactly the one licence file. Paths are repository-relative, posix,
  without wildcards.
- `name-guard.mjs`: `readVendored()` loads the list once. `checkFile(rel, content, banned, vendored)` skips the
  content check only when `rel` equals a listed path exactly and the SHA-256 of `content` (the staged blob for
  `--staged`, the working file for `check`) equals the listed hash. The path check always runs. A listed file with
  other bytes is checked normally, so any edit to it is reported like any other file. `hookDecision` passes no
  exception for editor writes (an agent write is never the verified upstream file), so the editor hook still
  refuses writing that text by hand.
- `check` also fails when a listed entry is stale: the path is not tracked, or the tracked bytes do not match the
  hash. The list cannot silently keep an exemption for a file that changed or moved.
- The guard's own files that change: `tools/name-guard/name-guard.mjs`, new `tools/name-guard/vendored.json`,
  `tools/name-guard/name-guard.test.mjs`; the rule is written in `docs/confidentiality.md` and the `name-guard`
  spec. The CI step and the pre-commit hook stay as they are.
- This is repository infrastructure; the person confirms it at plan approval.

### D3. Staged layout in the built app

```text
xr-controllers/
  manifest.json            { version: 1, package, packageVersion, profiles: [{ id, path, fallbacks, hands: ["left","right"] }] }
  NOTICE.md                copied from the package
  LICENSE.md               upstream, byte for byte
  profile-<n>/profile.json upstream, byte for byte
  profile-<n>/left.glb     upstream, byte for byte
  profile-<n>/right.glb    upstream, byte for byte
```

`stageControllerModels` writes `manifest.json` from the committed `profile.json` files: `id` is `profileId`,
`fallbacks` is `fallbackProfileIds`, `path` the relative folder, `hands` the layouts present. All paths are
relative and are refused if absolute, containing `..` or a URL scheme. The folder name `xr-controllers` is neutral
and fixed; the runtime and the stager share it as one constant. The function returns the written files with
hashes for the staging inventory.

### D4. The setting and how it reaches the built app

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
- Meaning (confirmed): `realistic` = model at the grip plus the ray and cursor from `controller-input`; `simple` =
  the ray and cursor only; `off` = no model and no ray line, the hit cursor stays and input still works. With
  `headset.controllers === false` none of this runs.

### D5. Staging hook

- `stageResolvedInputs` gets `options.xr` (from `headset-input-default`). When `xr.controllers !== false` and
  `xr.controllerModels === 'realistic'`, after copying the app and before inventory and the size report, it calls
  `stageControllerModels(<folder>/app/xr-controllers)`. Its bytes are counted in the closure totals and the files
  join the managed `app/` inventory, so the existing APK asset verification covers them. A name clash with an
  app's own `xr-controllers/` folder stops the build with a clear message.
- Host builds (`buildTargetOf(m) !== 'webxr'`) never pass `xr`, so they never get the folder, also when an app's
  manifest carries a `headset` object.
- Source export (`source-staging.ts`) does not copy the files: they are build output, and an exported source
  rebuild stamps `simple`.

### D6. Runtime loader (`packages/runtime/src/xr-controller-models.ts`, neutral, no assets, no device names)

- Created by `xr-controllers.ts` only in a headset session with `controllerModels === 'realistic'`. Nothing is
  fetched or imported before the first tracked controller appears.
- `loadManifest()` fetches `new URL('xr-controllers/manifest.json', document.baseURI)` once per session
  (same-origin; in Embed this is the local asset origin). It validates the shape and the relative paths (D3).
  A failure logs one `[runtime]` warning and switches the session to `simple`.
- Code: `await import('three/examples/jsm/loaders/GLTFLoader.js')` and
  `await import('three/examples/jsm/libs/motion-controllers.module.js')`, lazy, so Vite emits them as a separate
  chunk that host apps never request. `XRControllerModelFactory` and `profilesList.json` are never used.
- Cache: one parsed glTF per profile and hand, `clone(true)` per controller; disposed (geometries, materials,
  textures) when the session ends.

### D7. Profile resolution with fallbacks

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

### D8. Animation from gamepad values

- Per controller: `new MotionController(inputSourceLike, profileJson, assetUrl)` using the source's `handedness`,
  `profiles` and `gamepad`. Each XR frame, after `XrControllers.read`, call `updateFromGamepad()`.
- Apply visual responses (own ~30-line function, same rules as the reference factory): for each component's
  `visualResponses`, find `valueNode`, `minNode`, `maxNode` by name once after load; `transform` responses slerp the
  quaternion and lerp the position between min and max by `value`; `visibility` responses set `visible`. Missing
  nodes are skipped with one warning per profile and response.
- Without an `xr-standard` gamepad the model is shown at rest.

### D9. Placement and visibility

- `XrControllers.read` state gains `profiles` and the `gamepad` reference if `controller-input` does not already
  expose them. The model group is placed at the grip pose converted to the scene the same way as the ray, and is
  not pickable (`raycast` is a no-op), so it never takes UI targets.
- Hidden when: the setting is not `realistic`; the controller has no grip pose this frame; any hand is tracked in
  this frame (all controller models hide; they reappear when no hand is tracked); the profile resolves to `null`.
  Removed when the source leaves. The ray and cursor keep the `controller-input` rules, except `off` hides the line.

## Size impact

- Repository: +2,395,809 bytes of committed model and profile files plus about 3 KB of licence, notice and lock,
  once in history (and again only when the pin is updated).
- Realistic headset build: the same 2.4 MB plus a small manifest, in the built app, the Embed APK (embedded PNG
  textures barely compress) and the published headset site.
- Every app build (runtime is shared): one lazy chunk with `GLTFLoader` and `motion-controllers` (about 124 KB of
  source, roughly 60 KB minified) emitted but never requested outside a realistic headset session. Host builds
  get no model files.
- No download at install, build or run time.

## Risks / Trade-offs

- [Dependency on unmerged work] -> implementation starts only after `controller-input` and
  `headset-input-default` are merged; the first task rebases and adds the MODIFIED delta for `controller-input`.
- [A guard exception could be widened later] -> exact path and exact hash only, contents only, no wildcards,
  stale entries fail the check, editor writes get no exception, and the list and rule are reviewed like code.
- [Line-ending conversion breaks hashes] -> the `-text` attribute; a test compares committed bytes with the lock.
- [Registry ids spell device makers] -> they stay inside the unmodified upstream `profile.json` bytes; our files use
  neutral folder names and read ids from those files.
- [Staged files and the delivery leak gate] -> the gate checks build-tool markers, author paths and credentials; a
  test runs it over a staged tree with the real files.
- [Embed WebView may lack WebXR] -> still open from earlier work; the models only appear where a session runs.
- [Upstream node names differ between profiles] -> D8 skips missing nodes; a test loads each real profile and
  checks that every visual response finds its nodes.
- [Browser preview and exported-source rebuilds show only the ray] -> stated in docs; previews can serve the files
  later if wanted.

## Migration Plan

Additive. Existing headset apps get `realistic` by default at their next headset build; host apps are unchanged.
Rollback: set Simple ray, or revert; no stored data changes.
