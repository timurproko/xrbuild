## Context

- `controller-input` (merged) reads each tracked-pointer WebXR input source without a hand in
  `XrControllers.read` (`packages/runtime/src/webxr.ts`). `XrControllerState` carries a stable id, handedness, the
  target ray and the grip pose in the panel frame, pressed buttons, the thumbstick axes and `profiles`, but not the
  analog button values. `xr-controller-rays.ts` (`ControllerRays`, owned by `index.ts` as `controllersObject`) draws
  one beam and one cursor per controller. Its spec says the runtime draws no controller models and fetches no
  assets; this change lifts that for the realistic setting.
- `headset-input-default` (merged) adds the manifest object `headset: { hands?, controllers?, handRay? }`,
  `headsetInputsOf(m)` in `projects.ts`, the headset Build tab checkboxes, and stamps
  `globalThis.__APP_XR_INPUTS__ = { hands, controllers, handRay }` through the `xr` argument (`XrInputs`) of
  `handPolicyDocument`. `stageResolvedInputs` passes `options.headsetInputs`; the runtime reads the stamp with
  `headsetInputs()` in `hand-source.ts`.
- `third-party-vendored` (merged) makes `third_party/` a tracked area of unmodified upstream packages,
  `third_party/<id>/vendored.json` + `files/`, written only by `pnpm vendored add|update|remove`, verified offline by
  the name guard and online against the pinned archive in CI (`vendored-material` spec). Builds copy area files only
  through `stageVendored(id, destination, { include })` (`tools/vendored/stage.mjs`), which verifies the package,
  copies the selected files and the licence, writes `VENDORED-NOTICE.txt` and returns `{ path, size, sha256 }`.
  The area's `.gitattributes` rule keeps the bytes exact; limits are 4 MiB per file and 8 MiB per package.
- Headset packages (`stageResolvedInputs` in `packages/control-panel/src/package-staging.ts`) and publications
  (`publicationApp` in `panel.ts` → `stagePackagerInputs` → `stageResolvedInputs`) copy the built app into a staging
  `app/` folder and stamp its `index.html`. The headset packager receives that tree read-only and verifies its
  inventory: with Embed on it embeds it in the APK (offline); with Embed off it opens the published route, whose
  files came from the same staging.
- The runtime package is vendored into every app (`copyAppRuntime`, `files: ["src","README.md"]`), so anything in
  `packages/runtime/src` reaches desktop and 3D-display apps. The control panel runs from the core checkout, which
  holds `third_party/` and `tools/`.
- The open input-profile asset package (version 1.0.20, MIT) has, per profile, `profile.json` (`profileId`,
  `layouts` per hand with components, `gamepad` indices, `visualResponses`, `fallbackProfileIds`) and
  `left.glb`/`right.glb` with `_min`/`_max`/`_value` nodes. The three chosen profiles weigh 2,395,809 bytes; no
  single file exceeds the area's per-file limit.
- three.js 0.170.0 (the runtime's peer dependency) ships `GLTFLoader` and `motion-controllers.module.js`. Its
  `XRControllerModelFactory` defaults to a CDN and needs `profilesList.json`; it is not used.

## Goals / Non-Goals

**Goals:** realistic controller models in headset sessions for the three chosen profiles, vendored and shipped
unmodified with their licence; offline in Embed, same-origin in published headset apps; no model bytes or loader
cost in host builds; buttons, trigger and thumbstick animate from gamepad values; a three-value app setting edited
only for headset apps; unknown controllers keep the simple ray.

**Non-Goals:** other profiles (no older-generation or generic models: the generic model alone is 4 MB); editing or
re-texturing models; an in-headset toggle or a runtime API to switch modes; models for tracked hands; controller
mapping schemas or a settings screen (separate work); any change to the vendored area, its tool or the name guard;
models in browser previews of the panel or in a rebuild from an exported source tree (both keep the ray, see Risks).

## Decisions

### D1. The files are a vendored package, `third_party/controller-profiles/`

- Added once, in this PR, by the maintainer step `pnpm vendored add controller-profiles --archive
  <registry tarball URL of version 1.0.20> --name <package name> --home <upstream repository URL> --version 1.0.20
  --licence-id MIT --root package/ --include <profile folder glob>` with one `--include` per chosen profile folder
  under `dist/profiles/` and the licence `LICENSE.md`. The tool records the archive SHA-256, copies the entries byte
  for byte and writes `vendored.json`. The area diff is only what the tool wrote; CI runs `verify --upstream` on it.
- Layout (upstream paths kept, as the area requires):

```text
third_party/controller-profiles/
  vendored.json
  files/
    LICENSE.md
    dist/profiles/<profile id>/profile.json   three profiles, upstream layout
    dist/profiles/<profile id>/left.glb
    dist/profiles/<profile id>/right.glb
```

- The repository ignores `dist/` folders; `.gitignore` re-includes `third_party/*/files/**` so upstream layouts are
  tracked as published.
- Device-maker ids appear only in upstream paths and bytes inside the package, which the area allows. Our code,
  tests, specs, docs and PR text use the neutral id `controller-profiles` and read profile ids from the vendored
  `profile.json` files. The exact `add` command line, which spells them, is run once and not written into docs.
- Updating the pin: `pnpm vendored update controller-profiles --archive <new tarball URL>` in a reviewed PR. A new
  upstream version that renames a profile folder fails the update, and the profile tests below catch changed node
  names.
- Alternatives rejected: runtime `src` (vendored into every app); a headset-only workspace package with its own lock
  and a name-guard exception (superseded by the vendored area); the headset packager plugin (receives a read-only
  tree and is not on the publication path); a fetch at build or run time (network, CDN, offline Embed).

### D2. Staged layout in the built app

```text
xr-controllers/                  staged by stageVendored, plus our manifest
  manifest.json                  ours: { version: 1, profiles: [{ id, path, fallbacks, hands }] }
  VENDORED-NOTICE.txt            generated by stageVendored
  LICENSE.md                     upstream, byte for byte
  dist/profiles/<id>/...         upstream, byte for byte
```

New `packages/control-panel/src/controller-models.ts`:

- `CONTROLLER_MODELS_FOLDER = 'xr-controllers'` and `CONTROLLER_PROFILES_PACKAGE = 'controller-profiles'`. The
  runtime spells the same folder name in its own constant; a test asserts they match.
- `stageControllerModels(appFolder, { repo })`: calls `stageVendored('controller-profiles',
  <appFolder>/xr-controllers, { repo })`, then reads each staged `dist/profiles/*/profile.json` and writes
  `manifest.json` with `id` = `profileId`, `path` = the folder relative to `xr-controllers/`, `fallbacks` =
  `fallbackProfileIds`, `hands` = the layouts present among `left` and `right` with a GLB on disk. Paths are refused
  if absolute, containing `..`, or carrying a URL scheme. It returns the `stageVendored` list plus the manifest entry,
  each with size and SHA-256, for the staging inventory.
- `repo` is the core checkout root the panel already resolves for other core resources. A missing or failing package
  stops the build with the `stageVendored` message; there is no silent fallback to `simple`.

### D3. The setting and how it reaches the built app

- Manifest: `headset.controllerModels?: 'realistic' | 'simple' | 'off'`. Unset means `realistic`. `validateManifest`
  rejects any other value with the field path. `headsetInputsOf(m)` returns `controllerModels` (resolved). The
  panel stores only `simple` or `off` and removes the field for `realistic`, like the existing checkboxes. `headset`
  is already personal configuration in `embedded-source-refresh.ts`.
- Panel: the headset Build tab (Hands, Controllers, Hand ray) gets a "Controller models" dropdown with Realistic,
  Simple ray and Off. It shows only for headset apps (`isHeadsetBuild`) and is disabled while Controllers is
  unchecked. Saves go through the existing manifest PUT.
- Stamp: `XrInputs` gains `controllerModels`; `handPolicyDocument` validates it and stamps
  `__APP_XR_INPUTS__ = { hands, controllers, handRay, controllerModels }`. Headset packages and publications always
  stamp the resolved value. Browser previews stamp `simple` (no files are served there).
- Runtime: `HeadsetInputs` gains `controllerModels`; `headsetInputs()` returns it, with `simple` for an absent or
  invalid value, so a page without the stamp never fetches anything. No exported setter: the person in the headset
  cannot switch it.
- Meaning: `realistic` = model at the grip plus the ray and cursor; `simple` = ray and cursor only; `off` = no
  model and no ray line, the hit cursor stays and input still works. With `controllers: false` none of this runs.

### D4. Staging hook

- In `stageResolvedInputs`, when `options.headsetInputs?.controllers` and `controllerModels === 'realistic'`, after
  the app copy and the `index.html` stamp and before the inventory and size report, call
  `stageControllerModels(<folder>/app)`. Its bytes are added to the closure totals and its files join the managed
  `app/` inventory, so the existing APK asset verification covers them. A clash with an app's own `xr-controllers/`
  path stops the build with a clear message (`stageVendored` already refuses to overwrite).
- Host builds never set `headsetInputs`, so they never get the folder, also when the manifest carries `headset`.
- Source export does not copy the files: they are build output, and an exported source rebuild stamps `simple`.
- The package leak gate and `package-content.ts` checks run unchanged over the staged files.

### D5. Runtime loader (`packages/runtime/src/xr-controller-models.ts`, no assets, no device names)

- `ControllerModels` (a `THREE.Group`) is created by `index.ts` next to `controllersObject` only in a headset
  session with `controllerModels === 'realistic'`. Nothing is fetched or imported before the first tracked
  controller appears.
- `loadManifest()` fetches `new URL('xr-controllers/manifest.json', document.baseURI)` once per session and
  validates the shape and the relative paths (D2). A failure logs one `[runtime]` warning and treats the session as
  `simple`.
- Code: `await import('three/examples/jsm/loaders/GLTFLoader.js')`, lazy, so Vite emits it as a separate chunk that
  host apps never request. The input-profile `motion-controllers` module is not imported: it also carries the remote
  profile-list fetch, and the few rules needed (states, touch thresholds, axes on a unit circle) are a small function
  of our own (D7).
- Cache: one parsed glTF and one `profile.json` per profile and hand, `clone(true)` per controller; geometries,
  materials and textures are disposed when the session ends.

### D6. Profile resolution with fallbacks

Pure function `resolveControllerProfile(sourceProfiles, manifest, handedness, failed = new Set())`, exported:

1. Walk the source's `profiles` in order (WebXR lists the device id first, then its fallbacks). The first id that is
   in the manifest, not in `failed`, and has a model for the source's handedness wins.
2. If loading it fails (fetch, parse, or no node found for any component), add it to `failed`, try that profile's
   own staged `fallbacks`, then continue step 1.
3. Ids starting with `generic-` never match (none are staged). `handedness: 'none'` never matches.
4. Nothing left: `null`; the controller keeps the simple ray. One debug line per source, never per frame.

A newer device id that is not staged but lists a staged profile among its fallbacks therefore gets the staged one;
a controller whose list holds no staged id gets the ray.

### D7. Animation from gamepad values

- `XrControllerState` gains `gamepad: { buttons: { value, pressed, touched }[], axes: number[] } | null`, a snapshot
  of the source's gamepad read in `XrControllers.read` (no change to pointer behaviour).
- Per frame, each component's state and values come from that snapshot with the input-profile rules (pressed or value 1
  is pressed; touched or value above 0.05, or an axis beyond 0.1, is touched; axes clamped to the unit circle).
- Visual responses (own ~30-line function, same rules as the reference factory): per component response, find
  `valueNode`, `minNode`, `maxNode` by name once after load; `transform` responses slerp the quaternion and lerp the
  position between min and max by `value`; `visibility` responses set `visible`. Missing nodes are skipped with one
  warning per profile and response; the vendored models have no nodes for the left menu button, so it stays still.
  Without a gamepad the model shows at rest.

### D8. Placement and visibility

- The model is placed each frame at the grip pose, converted to the scene the same way as the ray, and its meshes
  get a no-op `raycast`, so it never takes UI targets.
- Hidden when the setting is not `realistic`; the controller has no grip pose this frame; any hand is tracked this
  frame (all controller models hide and reappear when no hand is tracked); the profile resolves to `null`. Removed
  when the source leaves.
- `ControllerRays` keeps the `controller-input` rules, except that with `off` it draws no beam and keeps the cursor.

## Size impact

- Repository: +2,395,809 bytes of model and profile files plus the licence and manifest, once in history (again only
  when the pin is updated), within the area's 8 MiB package limit.
- Realistic headset build: the same 2.4 MB plus a small manifest and notice, in the built app, the Embed APK (the
  embedded PNG textures barely compress) and the published headset site.
- Every app build (the runtime is shared): one lazy chunk with three.js's `GLTFLoader` (roughly 60 KB minified),
  emitted but never requested outside a realistic headset session. Host builds
  get no model files.
- No download at install, build or run time; CI downloads the pinned archive only to verify a change to the package.

## Risks / Trade-offs

- [Device names in our text] -> only the vendored upstream bytes and paths hold them; our files use the package id
  and read profile ids from the vendored `profile.json`; the name guard keeps checking everything else.
- [Upstream node names differ between profiles] -> D7 skips missing nodes; a test checks every visual response of
  every vendored profile against its GLB: only the left menu button has no nodes upstream.
- [Staged files and the package leak gate] -> the gate runs unchanged; a test runs it over a staged tree built from
  the real package.
- [Embed WebView may lack WebXR] -> still open from earlier work; the models only appear where a session runs.
- [Browser preview and exported-source rebuilds show only the ray] -> stated in docs; previews can serve the files
  later if wanted.
- [The panel runs without a core checkout] -> not a supported setup today; `stageVendored` fails with a clear
  message rather than producing a realistic build without models.

## Migration Plan

Additive. Existing headset apps get `realistic` at their next headset build; host apps are unchanged. Rollback: set
Simple ray, or revert (the revert also removes the vendored package); no stored data changes.
