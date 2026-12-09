## Context

PR 163 (`controller-input`, branch `feature/controller-input`) adds `packages/runtime/src/controller-mapping.ts`:

- `CONTROLLER_INPUTS`: `trigger`, `squeeze`, `thumbstick-up`, `thumbstick-down`, `thumbstick-left`,
  `thumbstick-right`, `thumbstick-click`, `button-a`, `button-b` (right), `button-x`, `button-y` (left), `menu`
  (left); each with the hands that have it.
- `CONTROLLER_ACTIONS`: `press`, `grab` (held), `step-up`, `step-down`, `recenter`, `none` (edge, thumbstick
  auto-repeat).
- `ControllerMapping = { version: 1, name, bindings: { left: Partial<Record<Input, Action>>, right: … } }`,
  `DEFAULT_CONTROLLER_MAPPING`, `parseControllerMapping(json)`, and `runtime.controllerMapping` /
  `runtime.setControllerMapping(mapping)`.

The coordinator brief for this task states that the merged PR 163 also has an **open action set** (an action id the
runtime does not know is delivered to the app as an `action` event) and **move-panel actions** for the thumbstick
(`panel-nearer`, `panel-farther`). Neither is in PR 163's plan text at the time of writing; see "Dependency on PR 163".

What exists in the panel to build on:

- Workspace stores with the same shape: Run presets (`packages/control-panel/src/run-presets-state.ts`: revision is
  the SHA-256 of the file bytes, a `.lock` lease file, write to a temp file then rename, 128 KB and 64-entry caps,
  `HttpError` 400/404/409) and Hands presets (`hands-presets-state.ts`, `resolveAppHandPreset`).
- REST routes in `panel.ts` (`api[0] === 'run' && api[1] === 'presets'`, hub event `run-presets-changed`).
- The per-app `handPreset` manifest field: validated in `projects.ts` `validateManifest`, kept for bundled apps in
  `project-run-settings.ts` (`validateRunOverrides`, `defaultsOf`, the manifest merge) and listed as personal in
  `embedded-source-refresh.ts`.
- Stamping: `hand-policy-document.ts` inserts `<!--app-hand-policy--><script>globalThis.__APP_HAND_POLICY__=…</script>`
  into `<head>`; called from `package-staging.ts` (packages), `source-staging.ts` (source export),
  `panel.ts` `publicationApp` (web publication) and `server.ts` (preview document). The runtime reads it in
  `packages/runtime/src/index.ts`.
- The app Settings card in `ui/app.js` (Cursor, Hands, Debug, one group per library; Hands and Debug are hidden for a
  Headset app, `isHeadset(sm) && !!sm.platform`), saved silently through `ui/settings-writer.js` and
  `PUT …/manifest`.
- The shared presets menu `ui/preset-menu.js` (choose, Duplicate, Rename, Delete with confirm, reorder by drag, Save
  preset…, Reset to defaults; one `protectedId`).
- `ui/DESIGN-SYSTEM.md`: shared dropdown (`installDropdowns`, `data-marks`, `data-details`), `renderField`,
  `xrb-help` / `field-error`, tokens in `design-system.css`, gallery cases in `design-system/gallery.js`. There is no
  illustration component yet.

## Goals / Non-Goals

**Goals:**

- A person picks a controller mapping per headset app and edits it on a drawing of the controllers.
- Schemas are shared in the workspace; built-ins never change; user copies are cheap to make.
- The chosen mapping travels with the project and is fixed into every WebXR build, so a package behaves the same
  offline as when it was built.
- Apps can offer their own actions without code in the panel.
- The format leaves room for per-device overrides from a later in-headset editor.

**Non-Goals:** editing in the headset; on-device storage; controller models; back or menu events; mapping the system
button; showing live button presses from a connected headset; host (non-WebXR) apps.

## Dependency on PR 163

This change starts only after PR 163 is merged. Implementation begins by rebasing this branch on the default branch.

It relies on these PR 163 parts: `CONTROLLER_INPUTS` with hands, `ControllerMapping`, `parseControllerMapping`,
`DEFAULT_CONTROLLER_MAPPING`, `setControllerMapping`, and app delivery of unknown action ids. If the merged PR 163
lacks any of the following, task group 1 adds it in `controller-mapping.ts` before anything else and records it in
the `controller-input` MODIFIED delta:

1. Open action set: an action id that matches `^[a-z][a-z0-9-]{0,31}$` and is not a core action is accepted by
   `parseControllerMapping` and delivered through `runtime.on('action', { action, hand, input, phase })`, with
   `phase` `down`/`up` for buttons and one `down` per edge (with auto-repeat) for thumbstick directions.
2. `panel-nearer` and `panel-farther`: edge actions that move the panel along the view direction by a fixed step,
   clamped to the panel's allowed distance.

If PR 163's names differ (for example `recenter-panel`), this change uses PR 163's names everywhere. The ids below
are this plan's working names.

## Decisions

### D1. Editor slots over the PR 163 inputs

The file format stores PR 163's per-direction inputs unchanged. The editor groups them into slots:

| Slot | Inputs | Kind | Left label / Right label |
| --- | --- | --- | --- |
| `trigger` | `trigger` | button | Trigger |
| `squeeze` | `squeeze` | button | Grip |
| `stick-vertical` | `thumbstick-up`, `thumbstick-down` | axis | Thumbstick up / down |
| `stick-horizontal` | `thumbstick-right`, `thumbstick-left` | axis | Thumbstick left / right |
| `stick-press` | `thumbstick-click` | button | Thumbstick press |
| `face-upper` | `button-y` / `button-b` | button | Y button / B button |
| `face-lower` | `button-x` / `button-a` | button | X button / A button |
| `menu` | `menu` (left only) | button | Menu button |
| `system` (right only) | none | reserved | System button: "Reserved by the system", never editable |

Choices offered per kind (`CORE_EDITOR_CHOICES` in `controller-schemas.ts`, each with a label):

- Button slots: `press` "Press / drag", `grab` "Grab", `step-up` "Step value up", `step-down` "Step value down",
  `recenter` "Recenter panel", the app's `button` actions, `none` "None".
- Axis slots: `step` "Step value" (positive direction, up or right, to `step-up`; negative to `step-down`),
  `panel-distance` "Panel nearer / farther" (vertical slot only: up to `panel-farther`, down to `panel-nearer`), the
  app's `axis` actions (same id on both directions), `none`.

An axis slot whose two directions hold anything else (possible only by hand-editing the file) shows "Mixed" and
keeps the file values until a choice is made. No back or menu actions exist.

### D2. Built-in schemas

Defined in code (`packages/runtime/src/controller-schemas.ts`, `BUILT_IN_SCHEMAS`), never written to the store,
ids reserved:

| Id | Name | Left | Right |
| --- | --- | --- | --- |
| `default` | Default | trigger press, grip grab, stick vertical panel nearer/farther, stick press recenter, rest none | trigger press, grip grab, stick vertical and horizontal step, rest none |
| `left-handed` | Left-handed mirror | Right's Default bindings (B to Y, A to X) | Left's Default bindings (Y to B, X to A; menu has no counterpart and becomes none) |
| `trigger-only` | Trigger only | trigger press, rest none | trigger press, rest none |

`DEFAULT_CONTROLLER_MAPPING` in `controller-mapping.ts` becomes `toControllerMapping(BUILT_IN_SCHEMAS.default)`, so an
app that has no baked mapping (for example run by its own dev server) behaves like one built with Default (D10).

### D3. Store format and rules

File `<workspace>/config/controllers/mappings.json`; missing file means no user schemas.

```json
{
  "version": 1,
  "schemas": [
    {
      "id": "c-5f0c7c64-1c1e-4f5e-9d0b-2a7c4b8e9f10",
      "name": "Seated demo",
      "basedOn": "default",
      "bindings": {
        "left":  { "trigger": "press", "squeeze": "grab", "thumbstick-up": "panel-farther", "thumbstick-down": "panel-nearer", "thumbstick-click": "recenter" },
        "right": { "trigger": "press", "squeeze": "grab", "thumbstick-up": "step-up", "thumbstick-down": "step-down", "thumbstick-right": "step-up", "thumbstick-left": "step-down", "button-a": "fire" }
      }
    }
  ]
}
```

- `id`: `c-` plus a random UUID; `name`: 1 to 40 printable characters, unique across user schemas and the built-in
  names; `basedOn`: optional built-in or user id it was duplicated from (information only).
- `bindings.<hand>`: keys must be inputs that hand has; a missing key means `none`; values are a core action or an
  app action id (`^[a-z][a-z0-9-]{0,31}$`). The store cannot know which app declares an id, so any well-formed id is
  accepted.
- Caps: 64 schemas, 128 KB. Validation shared with the runtime: `schemaBindingsErrors(bindings)` in
  `controller-schemas.ts`.
- Revision: SHA-256 of the file bytes (missing file: of `missing`), as `run-presets-state.ts`. Every mutation sends
  the revision it read; a mismatch is 409 "Controller mappings changed; reload before saving".
- Unreadable or invalid file: reads answer 409 naming the file; the Settings section shows that message and keeps
  built-ins usable; nothing rewrites the file.

### D4. REST and store module

`packages/control-panel/src/controller-mappings-state.ts` mirrors `run-presets-state.ts` (same lock, temp file,
rename and `assertWritablePath` guards) and exports `readControllerMappings`, `mutateControllerMappings` and
`resolveAppControllerMapping`. Routes in `panel.ts` next to `run/presets`:

| Method and path | Body | Result |
| --- | --- | --- |
| `GET /api/controllers/mappings` | | `{ revision, slots, choices, builtIns, schemas, usedBy }` |
| `POST /api/controllers/mappings` | `{ revision, from, name? }` | duplicate of a built-in or user schema; default name "Name copy", made unique; answers the state plus `id` |
| `PATCH /api/controllers/mappings/:id` | `{ revision, name }` | rename |
| `PUT /api/controllers/mappings/:id/bindings` | `{ revision, bindings }` | replace that schema's whole bindings table |
| `PUT /api/controllers/mappings/order` | `{ revision, order }` | reorder user schemas (every id exactly once) |
| `DELETE /api/controllers/mappings/:id` | `{ revision }` | delete |

- A built-in id in PATCH, PUT bindings or DELETE answers 409 "Built-in schemas are read-only".
- `usedBy` maps a schema id to the number of apps whose effective choice names it (manifests of the projects the
  panel lists, plus bundled apps' personal run settings).
- Every successful mutation sends hub event `controller-mappings-changed`; open pages re-read.
- `slots` and `choices` come from `controller-schemas.ts`, so the browser code holds no copy of the input or action
  lists.

### D5. Manifest fields

In `Manifest` (`projects.ts`) and `validateManifest`:

- `controllerMapping?: string`: `default`, `left-handed`, `trigger-only` or `^c-[0-9a-f-]{36}$`; else field error
  "controllerMapping must be a built-in or saved schema id". Unset reads as `default`.
- `controllerActions?: { id: string; label: string; kind: 'button' | 'axis' }[]`: at most 32; `id` as above, unique,
  not a core action or editor choice id (`press`, `grab`, `step-up`, `step-down`, `recenter`, `panel-nearer`,
  `panel-farther`, `step`, `panel-distance`, `none`); `label` 1 to 40 printable characters. Errors name the entry, for
  example `controllerActions[2].kind`. Validation lives in `controller-schemas.ts` (`appActionsErrors`) so the runtime
  docs and the panel agree.
- Bundled apps: `controllerMapping` is a personal run setting (`ProjectRunValues.controllerMapping`,
  `validateRunOverrides`, `defaultsOf`, the manifest merge in `project-run-settings.ts`) and is listed in the
  personal set of `embedded-source-refresh.ts`. `controllerActions` is authored product data and is not personal.

### D6. Resolution and build stamping

`resolveAppControllerMapping(core, workspace, manifest)` returns
`{ id, name, revision, mapping, notices }`:

- Missing user schema: Default, with notice "Controller mapping … is missing; using Default".
- A binding to an app action id this app does not declare, or of the other kind: kept (the runtime delivers it as
  an event the app ignores) with a notice naming slot and id.
- `mapping` is `toControllerMapping(schema)`, checked with PR 163's `parseControllerMapping`.
- `revision` is the first 16 hex characters of SHA-256 over the canonical JSON of the bindings.

New `controller-mapping-document.ts`, sibling of `hand-policy-document.ts`:

```html
<!--app-controller-mapping--><script>globalThis.__APP_CONTROLLER_MAPPING__={…ControllerMapping…};globalThis.__APP_CONTROLLER_SCHEMA__={"id":"c-…","name":"Seated demo","revision":"3f9a…"};</script><!--/app-controller-mapping-->
```

- Inserted after `<head>` like the hand policy; an earlier block is removed first, so stamping is idempotent.
- The JSON is escaped for an inline script: `<` to `<`, and U+2028 and U+2029 escaped, because schema names are
  user text. Neutral `APP` naming only (docs/confidentiality.md).
- Stamped for every output of an app whose target is `webxr`: Headset packages (`package-staging.ts`, through
  `packageRunInputs`), source export (`source-staging.ts`), web publication (`publicationApp`) and the preview
  document (`server.ts`, the route that already stamps the hand policy). Host apps are not stamped.
- The build and publish job logs write one line, for example
  `controller mapping: Seated demo (c-5f0c…), revision 3f9a…, 2 app actions`, plus each notice as a warning line.

### D7. Runtime applies the baked mapping at start

In `packages/runtime/src/index.ts`, where `__APP_HAND_POLICY__` is read: when `__APP_CONTROLLER_MAPPING__` is
present, `parseControllerMapping` it and call `setControllerMapping`. If it is invalid, log
`[runtime] baked controller mapping ignored: <path>` once and keep the default. `runtime.controllerSchema` exposes
`{ id, name, revision }` or `null`. An app calling `setControllerMapping` later still wins, as PR 163 defines.

### D8. Ready for per-device overrides (later task)

Nothing here writes or reads overrides. The later in-headset editor stores overrides on the device keyed by app id
plus `__APP_CONTROLLER_SCHEMA__.id`, layers them over the baked mapping and drops them when the baked `revision`
changes. That is why the baked document carries id and revision.

### D9. Panel UI

![Controllers section mock](controllers-section-mock.svg)

The mock above is the first version of the drawing (own line art, made with a small generator script, not traced
from any reference). It shows a user schema in use and the open menu of the right A button with this app's actions.

**Where.** A Controllers group in the app Settings card (`ui/app.js`), shown only when `isHeadset(sm) && !!sm.platform`
(the same test that hides Hands), placed after Cursor and before library groups. In the tabbed card it is a tab like
the others. Locked while the app runs, like the Hands preset (spec "Saved settings lock with the run").

**Schema row.** `renderField('Schema', …)` with the shared dropdown: built-ins first with detail text "Built-in"
(`data-details`), then user schemas in store order; a missing schema shows as "Missing schema" with a `warn` mark.
Choosing writes `controllerMapping` silently through `settings-writer.js` (bundled apps: personal run settings),
with the existing "Not saved." and Retry on failure. Next to it the presets icon from `mountPresetMenu` lists the same
schemas: Duplicate, Rename, Delete (confirm text names the number of apps that fall back to Default), drag to
reorder. `preset-menu.js` gets two options: `readOnlyIds` (a set; Rename and Delete hidden for those, as for today's
`protectedId`) and `customValues: false` (no Custom row, no Save preset…, no Reset to defaults). Hands and Run keep
their behaviour.

**Hint.** An `xrb-help` line under the row: built-in "Built-in schemas are read-only. Duplicate it to change a
button." with a small Duplicate button that copies it and selects the copy for this app; user schema "Used by N apps.
Each gets a change at its next build."

**Stage.** New `ui/controller-mapping.js` renders two halves, Left controller and Right controller, each a callout
column on its outer side and the art on its inner side. New `ui/controller-art.js` exports the SVG of the front view
and the side view per hand as strings, plus the anchor point of each input in SVG units. Every input element has
`data-input="<hand>.<slot>"`. Strokes use `currentColor`; fills use theme tokens, so both themes work.

- Callouts: a colour dot, a muted label, and a shared dropdown labelled for assistive technology as "Left trigger",
  "Right A button" and so on. A built-in schema shows the values with the dropdowns disabled. The system button
  callout is static text "Reserved by the system".
- Menus list only the choices of the slot's kind (D1). App actions follow under an "App actions" group label. If the
  shared dropdown has no group label, add an `xrb-option-group` row to the shared dropdown in `design-system.js` with
  a gallery example. An undeclared or wrong-kind app action shows with a `warn` mark and the detail "Not declared by
  this app" or "Axis action".
- Leader lines: one absolutely positioned SVG overlay draws a line from each callout's edge to its anchor, computed
  from `getBoundingClientRect` and the art's `getScreenCTM`, redrawn by a `ResizeObserver`. Below 720 px of card
  width the halves stack; below 480 px the lines are hidden and the dots alone tie callouts to the colour-coded art.
- Linking: hover or focus on a callout highlights its element (thicker stroke, `is-active`); clicking an element
  opens its callout's menu. The art is `aria-hidden`; the callouts carry the semantics.
- Colours by input group, as new design-system tokens that reference existing ones (no copied values):
  `--xrb-input-trigger: var(--accent)`, `--xrb-input-grip: var(--test)`, `--xrb-input-stick: var(--chart-violet)`,
  `--xrb-input-face: var(--update)`, `--xrb-input-system: var(--muted)`.
- Saving an edit: `PUT …/bindings` with the whole table and the revision; on 409 the section re-reads and shows the
  stored value with the shared "Not saved." feedback; other pages refresh on `controller-mappings-changed`.

**Design system.** The art, callouts and lines are one shared component `xrb-controller-map` in
`design-system.css`, documented in `DESIGN-SYSTEM.md` (Components list) and shown as a gallery case "Controller map"
registered in `design-system/gallery.js`, as `DESIGN-SYSTEM.md` requires for new shared visuals. `style.css` only
places it in the Settings card.

### D10. Spec deltas

- New capability `controller-mappings` (delta with `## Purpose`): schemas, built-ins, manifest fields, resolution,
  stamping, start-up application.
- `control-panel`: ADDED requirements for the Controllers section and the drawn controllers.
- `controller-input`: a MODIFIED delta of "Controllers act through a replaceable mapping" (default equals the Default
  schema; open action ids if PR 163 lacks them). It can only be written after PR 163's change is finalized into
  `openspec/specs/controller-input`, so task 1.1 adds it after the rebase. Until then this change has no delta for it.

## Risks / Trade-offs

- [PR 163 lands with different names or without the open action set or move-panel actions] -> task 1.1 aligns names
  and fills the gap in `controller-mapping.ts` with tests, before the panel work.
- [Changing the runtime default changes behaviour for apps without a baked mapping (left thumbstick moves the panel
  instead of stepping)] -> it only affects apps run outside the panel's builds; the change is named in the
  `controller-input` delta and the runtime README.
- [A user schema is edited while several apps use it] -> the hint says how many apps use it; packages already built
  keep the mapping they were built with.
- [Schema names are user text inside an inline script] -> escaping in D6 plus a test with `</script>` in a name.
- [The drawing reads as a real product] -> it is generic, drawn for this project, with no vendor marks; references
  were used only for the idea of a front view, side view and colour-coded callouts.
- [Callout lines are fragile at odd widths] -> they are computed from layout, stacked or hidden at narrow widths,
  and covered by a browser test at three widths.
- [Hand-edited store with mixed axis directions] -> shown as "Mixed" and preserved, not normalised on read.

## Migration Plan

Additive. Apps without `controllerMapping` build with Default. The store file appears on the first duplicate. No
existing manifest, store or output changes until a person makes a choice. Rollback: remove the fields; the runtime
falls back to its default.
