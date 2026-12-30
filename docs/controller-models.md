# Controller models

Headset apps can show realistic models of the controllers a person holds, with their buttons, trigger and thumbstick
moving as they are pressed. The setting is per app: the **Pointer** tab's **Controller** switch, shown for headset apps while **Controllers** is on, with
Controllers in **Ray pointer**'s **Mode** for the controller's ray (app.json `headset.controllerModels`, and
`headset.controllerRay: false` for a model without its ray). It changes while a headset Run plays, for that run only. The selected Headset Run preset or Custom values reach the device through **Publish**, which stamps the published page and includes the required Realistic assets. Changing this setting requires re-publishing; rebuilding the launcher alone does not apply it. The installed launcher uses the new page on its next load without an APK rebuild solely for this setting.

| Value | Pointer tab | What a headset session draws | What the build carries |
| --- | --- | --- | --- |
| `realistic` (default, not stored) | Controller on, Controllers in Ray pointer's Mode | a model at each supported controller's grip, plus its ray | the models, about 2.4 MB |
| `realistic`, `controllerRay: false` | Controller on, no Controllers in Ray pointer's Mode | the model without a ray | the models, about 2.4 MB |
| `simple` | Controller off, Controllers in Ray pointer's Mode | the ray | nothing extra |
| `off` | Controller off, no Controllers in Ray pointer's Mode | neither; input still works | nothing extra |

The dot where a controller points is **Dot**'s choice (Controllers in its **Mode**) in every row.

There is no switch inside the headset. Desktop and 3D-display apps never carry the models. A controller whose profile is
not staged, a model that fails to load, or a page without staged models draws no model, and its ray only while Ray pointer has Controllers. Ordinary browser previews and rebuilds of an exported source tree draw the simple ray (they have no staged models). Every Headset Run, whatever Input it started with, serves verified models in both dev and built modes, even with the Controller switch off; the runtime requests them only while it is on.

## Where the files come from

The models are three profiles of the open WebXR input-profile asset package (MIT), vendored unmodified as the package
`controller-profiles` in the committed, verified area `third_party/controller-profiles/`
([vendored material](confidentiality.md#vendored-material)). Its `vendored.json` pins the published version (1.0.20),
the registry archive and its SHA-256, and the size and SHA-256 of every file; the name guard checks them on every
commit and CI compares them byte for byte with the archive whenever the package changes.

## How a headset build carries them

For a headset package or publication with `realistic`, the control panel's `stageControllerModels`
(`packages/control-panel/src/controller-models.ts`) copies the package through `stageVendored` into the built app:

```text
app/xr-controllers/
  manifest.json            ours: profile id, folder, fallbacks and hands, read from each profile.json
  VENDORED-NOTICE.txt      generated: upstream, version, licence, unmodified
  LICENSE.md               upstream licence, byte for byte
  dist/profiles/<id>/...   profile.json, left.glb, right.glb, byte for byte
```

The files join the built app. An Embedded Headset package serves them from its localhost origin; a published package
loads them from the published site's origin. An app that has its own `xr-controllers/` folder cannot be packaged with `realistic`.

## Headset Run

Every Headset Run stages the verified vendored files into run-owned temporary storage and serves them at the page's `xr-controllers/` base in both built and dev modes, including a prewarmed dev server. Stop or a failed start removes the staged files; the project is not changed. The hit dot faces each eye and draws above scene depth, keeping its existing 5 mm radius and colours.

## In the session

The runtime (`packages/runtime/src/xr-controller-models.ts`, no model files, no device names) reads
`xr-controllers/manifest.json` the first time a controller appears, picks the first staged profile in the controller's
WebXR profile list (device id first, then its fallbacks) and loads its glTF with three.js's `GLTFLoader`, imported only
then. Each frame the model follows the grip pose and moves its nodes from the gamepad through the profile's visual
responses. The upstream models have no nodes for the left controller's menu button, so that button does not move.
Models take no UI input. With Hands and Controllers both on, picking up a controller hides the hand on that side, with its ray and touch, so the model shows with one ray; the other hand keeps working. A controller put down shows the hand again after 0.25 s, and a model hides only while a hand of its own side is drawn, so a hand on one side leaves the other controller drawn.

## Size

- Repository: about 2.4 MB, once (again only when the pin changes).
- Each realistic Headset publication: about 2.4 MB, served from the app's origin. The launcher APK does not execute or serve these model assets.
- Every app: one lazily loaded chunk with three.js's glTF loader, requested only in a realistic headset session.

## Updating the pin

Run `pnpm vendored update controller-profiles --archive <new registry archive URL> --version <version>` in a reviewed
pull request, then the focused tests:
`node --test packages/control-panel/test/controller-models.test.ts` and
`npx tsx --test packages/runtime/test/controller-models.test.ts`. They check the staged bytes, the manifest and that
every animation node is in its model.
