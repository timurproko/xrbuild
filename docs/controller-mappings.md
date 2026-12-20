# Controller mappings

A headset app's tracked controllers do what a **controller mapping schema** says: each button and stick of each hand
is bound to an action. The runtime defines the inputs and core actions (see
[the runtime README](../packages/runtime/README.md#controllers-in-a-headset-session)); this page covers the schemas the
workspace keeps, how an app chooses one and declares its own actions, and how the choice reaches a build.

## Shipped presets

Three presets ship with the runtime (`BUILT_IN_SCHEMAS` in `packages/runtime/src/controller-schemas.ts`). The store
holds them as ordinary presets: they can be edited, renamed, deleted and reordered like any other, and restoring
defaults brings the shipped three back.

| Id | Name | Left hand | Right hand |
| --- | --- | --- | --- |
| `default` | Default | trigger press, squeeze grab, stick up/down moves the panel nearer or farther, stick press recenters the panel | trigger press, squeeze grab, stick up/right steps the value up, down/left steps it down |
| `left-handed` | Left-handed mirror | the Default right hand | the Default left hand |
| `trigger-only` | Trigger only | trigger press | trigger press |

An app with no choice uses Default. The right controller's system button is reserved and cannot be bound.

## The workspace store

Presets live in `config/controllers/mappings.json` of the workspace; without that file the three shipped presets are
listed. An app's own **Custom** mapping is stored with its `owner` and is not listed as a preset:

```json
{ "version": 2, "schemas": [
  { "id": "default", "name": "Default", "bindings": { "left": { "trigger": "press" }, "right": { "trigger": "press" } } },
  { "id": "c-0f6c…", "name": "Default copy", "basedOn": "default",
    "bindings": { "left": { "trigger": "press" }, "right": { "trigger": "press", "button-a": "fire" } } },
  { "id": "c-91a2…", "name": "Custom", "owner": "my-app", "bindings": { "left": {}, "right": { "trigger": "fire" } } }
] }
```

A version 1 store (user schemas only) is read with the shipped presets ahead of its schemas.

- New ids are `c-` followed by a lowercase UUID; preset names are 1 to 40 characters and unique.
- At most 64 presets beyond the shipped three, one Custom per app, and 512 KB. Writes are serialized, atomic and carry the store's revision: a stale revision is
  refused with 409 and the panel reads the store again.
- The panel's REST routes are `GET /api/controllers/mappings`, `POST` (duplicate), `POST …/custom` (an app's
  Custom), `POST …/save` (Save preset), `POST …/reset` (restore defaults), `PUT …/order`, `PUT …/:id/bindings`,
  `PATCH …/:id` (rename) and `DELETE …/:id`. Each change sends the
  `controller-mappings-changed` event to every open panel page.
- An invalid store is reported in the Controllers section and left untouched; an app that chose a user schema then
  builds with Default and a warning.

## An app's choice and its own actions

`app.json` (or a bundled app's personal run settings) holds:

```json
{ "controllerMapping": "c-0f6c…",
  "controllerActions": [ { "id": "fire", "label": "Fire", "kind": "button" },
                         { "id": "zoom", "label": "Zoom", "kind": "axis" } ] }
```

- `controllerMapping` names a preset or the app's Custom. A schema that no longer exists builds with Default and a
  warning.
- `controllerActions` lists up to 32 actions the app handles. Ids match `^[A-Za-z][A-Za-z0-9._:-]{0,63}$` and must not
  be a core action or repeat; labels are 1 to 40 characters. A `button` action fits buttons and a stick direction; an
  `axis` action fits a stick axis.
- A schema may bind an action the app does not declare. The build keeps it and logs a warning; the Controllers section
  marks it **Not declared by this app**.

## In a build

WebXR staged pages (package inputs, previews, publications and source exports) carry the resolved mapping. A Headset APK is only a launcher: the **published page**, not its local package input, owns the mapping used on the device:

```html
<!--app-controller-mapping--><script>globalThis.__APP_CONTROLLER_MAPPING__={…};
globalThis.__APP_CONTROLLER_SCHEMA__={"id":"default","name":"Default","revision":"…"};</script><!--/app-controller-mapping-->
```

The build log names the schema, its revision and the number of app actions, with a warning line for each notice. At
start the runtime applies the mapping (`runtime.controllerSchema` names the schema). An invalid one is ignored with a
console warning and Default stays. App actions reach the app through `runtime.onControllerAction`:

```js
runtime.onControllerAction((e) => {
  if (e.action === 'fire' && e.phase === 'pressed') fire();
  if (e.action === 'zoom') zoom(e.value);
});
```

A schema edit reaches a preview on its next load. For Headset, choose **Headset** as the app's platform and set its inputs in **Settings → General** (or apply a Headset Run preset), then **Publish**: while the app runs on Headset, Publish stamps those input settings and the app's resolved LEFT/RIGHT bindings and revision into the actual published page. While it runs on Desktop or Browser, Publish makes an ordinary page, also when Headset settings are saved. Mapping choice is app-owned, not stored inside the Run preset.

The settings and bindings are taken when Publish, Build or Export is pressed. A schema edited while that job waits reaches the next one.

Changing either controller's bindings (even under the same schema ID), input membership, Controller models or Hand ray requires **re-publishing**. Rebuilding the APK alone does not apply those changes. An installed launcher at the same published address picks them up on its next page load without an APK rebuild solely for settings; a running app keeps its starting mapping. Build still checks only whether the app has a live publication, not whether local settings or source match it.

## App → Controllers

Headset apps (a WebXR target with a platform) show **Controllers** in the **App** card below Settings,
after the app's own settings and UI Kit, while Controllers is one of the Headset inputs in General:

- The **schema menu** (the gear on the Controllers heading, named *Controller schemas*) chooses the app's schema. It
  is not the Run presets icon in the Runtime header; Run presets never change a schema or a binding. There is no
  separate Schema dropdown in the content. The menu opens immediately from the cached schemas while any background
  refresh runs silently. Schemas and rendering dependencies load alongside project data before Settings first renders;
  cold startup uses the normal page loader, not a separate controller-loading part. A failed schema read shows a local
  error without hiding the project list.
- Right-click a preset in that menu for **Rename**, **Duplicate** and **Delete**; presets can also be dragged to
  reorder. The shipped presets (Default, Left-handed mirror, Trigger only) are ordinary editable presets stored with
  the others, and the menu can restore the shipped defaults. Delete names how many apps fall back to Default.
- Editing an input while a preset is chosen makes it the app's own **Custom** mapping; a preset is overwritten only
  through Save preset.
- **Left** and **Right** are small groups of the Controllers part, shown together in APP in both the expanded and the
  compact view; there are no separate LEFT or RIGHT tabs. Each has a drawing with a field per input, listing None first
  and then only the choices that fit that input (button or axis) and this app's own actions; an edit saves at once.
  If you open another input's menu during the first Custom save, you can finish that choice without reopening the menu.
- The schema menu and binding edits are locked while the app runs. No extra Duplicate button or read-only
  instructional text is shown in the content; missing-schema and store-error diagnostics are retained.

The drawing and callouts are the shared `controller-map.js` component; see [UI components](ui-components.md#controller-map).
