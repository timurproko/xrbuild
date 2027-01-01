# Controller mappings

A headset app's tracked controllers do what a **controller mapping schema** says: each button and stick of each hand
is bound to an action. The runtime defines the inputs and core actions (see
[the runtime README](../packages/runtime/README.md#controllers-in-a-headset-session)); this page covers the bindings a
Headset Run preset carries, the schemas the workspace keeps, an app's own mapping and declared actions, and how the
bindings reach a build.

## Shipped presets

Three presets ship with the runtime (`BUILT_IN_SCHEMAS` in `packages/runtime/src/controller-schemas.ts`). The store
lists them, and the panel reads them without writing. A person saves a binding choice as a Headset Run preset, not into
this store.

They are also built-in **Headset Run presets** (`src/portable-run-builtins.ts`): the Headset Run presets menu lists
Default, Left-handed mirror and Trigger only first in a fresh workspace, with or without a store. Each carries only that
schema's bindings until you save your own version. **Save preset… → Save to** lists the same named presets in the same
order. Save to **Default**, for example, to keep the current Headset settings under that name and in that position. The
workspace version survives reloads and XR Build updates; it does not edit the shipped preset or controller schema store.
To remove your version, right-click the row and choose **Restore shipped preset**. Apply the row again to copy the shipped
bindings and reset the block's other values to their defaults. Restoring the row does not change any app's working settings.
Shipped rows can be moved and duplicated, but cannot be renamed or deleted; their names remain reserved.

| Id | Name | Left hand | Right hand |
| --- | --- | --- | --- |
| `default` | Default | trigger press, squeeze grab, stick up/down moves the panel nearer or farther, stick press recenters the panel | trigger press, squeeze grab, stick up/right steps the value up, down/left steps it down |
| `left-handed` | Left-handed mirror | the Default right hand | the Default left hand |
| `trigger-only` | Trigger only | trigger press | trigger press |

An app with no choice uses Default. The right controller's system button is reserved and cannot be bound.

## Bindings in Headset Run settings

A Headset app's bindings are part of its Headset Run settings: the value `controllers` holds both hands whole, in a
schema's `bindings` shape, beside the app's other Headset values:

```json
{ "general": { "inputs": ["controllers"] },
  "controllers": { "left": { "trigger": "press", "squeeze": "grab" }, "right": { "trigger": "press", "button-a": "fire" } } }
```

- The Display block's **Run presets** menu saves, applies and resets them with the rest of the block. A binding edit
  makes the settings **Custom** until they are saved as a preset or another preset is chosen.
- Without `controllers`, the app uses its own mapping: the schema its `controllerMapping` names, or Default. The first
  binding edit starts from those shown bindings.
- A value with one hand only, an input the hand lacks or the right system button is refused, as in a schema. Browser
  and Desktop values have no `controllers`.
- The first panel start after this arrived copies each schema of the workspace store into the Headset Run presets once,
  named after it: saved presets, but not the shipped three (built-in Headset Run presets already), not an app's own
  Custom mapping, and not a schema whose bindings a Headset preset already carries. A name any listed preset uses gets
  a number. `config/run/controller-presets-copied.json`
  records the copy, so a copied preset you delete is not added again. A workspace without a store copies nothing.

## The workspace store

Schemas live in `config/controllers/mappings.json` of the workspace. They are the apps' own mappings and the source of
the one-time copy above. The panel only reads this file: no panel route creates, renames, edits, reorders or deletes a
schema, and it never rewrites the file. Without that file the three shipped presets are listed. An app's own **Custom**
mapping is stored with its `owner` and is not listed as a preset:

```json
{ "version": 2, "schemas": [
  { "id": "default", "name": "Default", "bindings": { "left": { "trigger": "press" }, "right": { "trigger": "press" } } },
  { "id": "c-0f6c…", "name": "Default copy", "basedOn": "default",
    "bindings": { "left": { "trigger": "press" }, "right": { "trigger": "press", "button-a": "fire" } } },
  { "id": "c-91a2…", "name": "Custom", "owner": "my-app", "bindings": { "left": {}, "right": { "trigger": "fire" } } }
] }
```

A version 1 store (user schemas only) is read with the shipped presets ahead of its schemas.

- Schema ids are `c-` followed by a lowercase UUID, and preset names are unique.
- Reads refuse a file over 512 KB and more than 64 presets beyond the shipped three. Its `revision` is a hash of the
  file's bytes, so it changes only when the file does.
- The only route is `GET /api/controllers/mappings`, which answers the store, the shipped presets and the editor slots.
  Other methods on it are not served.
- To change a stored schema, edit the file. A preview reads it at each load and a build resolves it at each build.
- An invalid store is reported in the Controller section and left untouched; an app that chose a user schema then
  builds with Default and a warning.

## An app's own mapping and actions

`app.json` (or a bundled app's personal run settings) holds:

```json
{ "controllerMapping": "c-0f6c…",
  "controllerActions": [ { "id": "fire", "label": "Fire", "kind": "button" },
                         { "id": "zoom", "label": "Zoom", "kind": "axis" } ] }
```

- `controllerMapping` names a preset or the app's Custom: the app's own mapping, used while its Headset Run settings
  carry no bindings. A schema that no longer exists builds with Default and a warning.
- `controllerActions` lists up to 32 actions the app handles. Ids match `^[A-Za-z][A-Za-z0-9._:-]{0,63}$` and must not
  be a core action or repeat; labels are 1 to 40 characters. A `button` action fits buttons and a stick direction; an
  `axis` action fits a stick axis.
- Bindings may name an action the app does not declare. The build keeps it and logs a warning; the Controller section
  marks it **Not declared by this app**.

## In a build

WebXR staged pages (package inputs, previews, publications and source exports) carry the resolved mapping. Publish,
Build and Export of a Headset app take the bindings its Headset Run settings carry, named after the applied preset (its
id and name) or `custom` and Custom; without saved bindings they take the app's own mapping. A browser preview always
takes the app's own mapping. A Headset APK is only a launcher: the **published page**, not its local package input, owns the mapping used on the device:

```html
<!--app-controller-mapping--><script>globalThis.__APP_CONTROLLER_MAPPING__={…};
globalThis.__APP_CONTROLLER_SCHEMA__={"id":"default","name":"Default","revision":"…"};</script><!--/app-controller-mapping-->
```

The build log names the mapping, its revision and the number of app actions, with a warning line for each notice. At
start the runtime applies the mapping (`runtime.controllerSchema` names the schema). An invalid one is ignored with a
console warning and Default stays. App actions reach the app through `runtime.onControllerAction`:

```js
runtime.onControllerAction((e) => {
  if (e.action === 'fire' && e.phase === 'pressed') fire();
  if (e.action === 'zoom') zoom(e.value);
});
```

For Headset, choose **Headset** as the app's platform and set its inputs and bindings in **Display** (or apply a Headset Run preset), then **Publish**: while the app runs on Headset, Publish stamps those input settings and LEFT/RIGHT bindings and their revision into the actual published page. While it runs on Desktop or Browser, Publish makes an ordinary page, also when Headset settings are saved.

The settings and bindings are taken when Publish, Build or Export is pressed. A binding edited while that job waits reaches the next one.

Changing either controller's bindings (even under the same preset), input membership or the Pointer tab's choices requires **re-publishing**. Rebuilding the APK alone does not apply those changes. An installed launcher at the same published address picks them up on its next page load without an APK rebuild solely for settings; a running app keeps its starting mapping. Build still checks only whether the app has a live publication, not whether local settings or source match it.

## Display → Controller

Headset apps (a WebXR target with a platform) show **Controller** in the **Display** block while Controllers is one of
the Headset inputs; folded, it is one of the block's tabs:

- The block has one preset menu, **Headset Run presets** in its header, for inputs, the Pointer tab's choices and
  both controllers' bindings. Controllers has no preset menu of its own, and choosing or resetting a Run preset redraws
  the bindings. Schemas and rendering dependencies load alongside project data before Settings first renders; cold
  startup uses the normal page loader, not a separate controller-loading part. A failed schema read shows a local error
  without hiding the project list.
- **Left** and **Right** are secondary tabs of the Controllers part, in both the expanded and the compact view: one
  controller shows at a time, and this browser keeps the one you chose. A platform that declares one side shows that
  side with its name and no tabs. Each side has a drawing with a field per input, listing None first and
  then only the choices that fit that input (button or axis) and this app's own actions; an edit saves to the app's
  Headset Run settings at once. If you open another input's menu during the first save, you can finish that choice
  without reopening the menu.
- Binding edits are locked while the app runs. When nothing is saved and the app's own schema was deleted, a note says
  builds use Default until a binding changes or a Run preset is chosen.

The drawing and callouts are the shared `ControllerMap` component, mounted by `mountControllerMap()` in `controller-map.js`; see [UI components](ui-components.md#controller-map).
