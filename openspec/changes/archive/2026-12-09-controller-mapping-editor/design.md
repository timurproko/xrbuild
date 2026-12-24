## Context

PR 163 (`controller-input`) is merged; its spec is `openspec/specs/controller-input/spec.md`. It added
`packages/runtime/src/controller-mapping.ts` and `controller-actions.ts`:

- `CONTROLLER_INPUTS` (id, kind, hands, label): buttons `trigger`, `squeeze`, `thumbstick-up`, `thumbstick-down`,
  `thumbstick-left`, `thumbstick-right`, `thumbstick-click`, `button-a`, `button-b` (right), `button-x`, `button-y`
  (left), `menu` (both hands); axes `thumbstick-x`, `thumbstick-y`.
- `CORE_CONTROLLER_ACTIONS` (id, kind, held, label): `press`, `grab` (button, held), `step-up`, `step-down`
  (button, repeat while held), `recenter-panel` (button), `move-panel` (axis: nearer or farther by stick
  deflection), `none` (any).
- An open action set: any other id matching `APP_ACTION_ID` (`^[A-Za-z][A-Za-z0-9._:-]{0,63}$`) is an app action and
  reaches `runtime.onControllerAction(listener)` as `ControllerActionEvent` (`pressed`/`released` for a button input,
  `value` for an axis input).
- `ControllerMapping = { version: 1, name, bindings: { left: Partial<Record<Input, ActionId>>, right: … } }`,
  `DEFAULT_CONTROLLER_MAPPING` (both hands: trigger press, squeeze grab, thumbstick directions step),
  `parseControllerMapping` (checks hands and action kinds, errors name the path), `runtime.controllerMapping`,
  `runtime.setControllerMapping(mapping)`.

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
- The app Settings card in `ui/pages/app.js` (Cursor, Hands, Debug, one group per library; Hands and Debug are hidden for a
  Headset app, `isHeadset(sm) && !!sm.platform`), saved silently through `ui/services/settings-writer.js` and
  `PUT …/manifest`.
- The shared presets menu `ui/features/shell/preset-menu.js` (choose, Duplicate, Rename, Delete with confirm, reorder by drag, Save
  preset…, Reset to defaults; one `protectedId`).
- `ui/design-system/DESIGN-SYSTEM.md`: shared dropdown (`installDropdowns`, `data-marks`, `data-details`), `renderField`,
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

Satisfied: PR 163 is merged and this branch contains it. This change uses its names unchanged (`recenter-panel`,
`move-panel`, `APP_ACTION_ID`, `onControllerAction`) and adds no runtime action. Its only change to PR 163's
behaviour is the default mapping (D2), recorded as a MODIFIED delta of `controller-input` (D10).

## Decisions

### D1. Editor slots over the PR 163 inputs

The file format stores PR 163's inputs unchanged. The editor groups them into slots:

| Slot | Inputs written | Kind | Left label / Right label |
| --- | --- | --- | --- |
| `trigger` | `trigger` | button | Trigger |
| `squeeze` | `squeeze` | button | Grip |
| `stick-vertical` | `thumbstick-up` + `thumbstick-down`, or `thumbstick-y` | axis | Thumbstick up / down |
| `stick-horizontal` | `thumbstick-right` + `thumbstick-left`, or `thumbstick-x` | axis | Thumbstick left / right |
| `stick-press` | `thumbstick-click` | button | Thumbstick press |
| `face-upper` | `button-y` / `button-b` | button | Y button / B button |
| `face-lower` | `button-x` / `button-a` | button | X button / A button |
| `menu` (left only) | `menu` | button | Menu button |
| `system` (right only) | right `menu` | reserved | System button: "Reserved by the system", never editable |

PR 163 lists `menu` on both hands; on the right controller it is the system button, which the system keeps. The
editor shows it as reserved and the store and manifest validation refuse a binding of `bindings.right.menu`
(`schemaBindingsErrors`). The runtime's `parseControllerMapping` stays as PR 163 made it.

Choices offered per kind (`CORE_EDITOR_CHOICES` in `controller-schemas.ts`, labels from the brief's wording):

- Button slots: `press` "Press / drag", `grab` "Grab", `step-up` "Step value up", `step-down` "Step value down",
  `recenter-panel` "Recenter panel", the app's `button` actions, `none` "None". One id written to the slot's input.
- Axis slots, each written as shown and clearing the slot's other inputs:
  - `step` "Step value": `thumbstick-up`/`thumbstick-right` to `step-up`, `thumbstick-down`/`thumbstick-left` to
    `step-down` (PR 163's direction buttons, so repeat while held works as today).
  - `move-panel` "Panel nearer / farther" (vertical slot only): `thumbstick-y` to `move-panel`.
  - an app `axis` action: `thumbstick-y` or `thumbstick-x` to its id.
  - `none`: nothing.

A slot whose stored inputs match none of these (possible only by hand-editing the file or by an app-set mapping)
shows "Mixed" and keeps the stored values until a choice is made. No back or menu actions exist.

### D2. Built-in schemas

Defined in code (`packages/runtime/src/controller-schemas.ts`, `BUILT_IN_SCHEMAS`), never written to the store,
ids reserved:

| Id | Name | Left | Right |
| --- | --- | --- | --- |
| `default` | Default | trigger press, grip grab, `thumbstick-y` move-panel, stick press recenter-panel, rest none | trigger press, grip grab, stick directions step (PR 163's default), rest none |
| `left-handed` | Left-handed mirror | Right's Default bindings (B to Y, A to X) | Left's Default bindings (Y to B, X to A; left `menu` has no counterpart, the right one is reserved) |
| `trigger-only` | Trigger only | trigger press, rest none | trigger press, rest none |

The Default differs from PR 163's symmetric default on the left hand only, so that panel placement is reachable
without app code and the mirror actually differs from Default. `DEFAULT_CONTROLLER_MAPPING` becomes
`toControllerMapping(BUILT_IN_SCHEMAS.default)`, so an app with no baked mapping (for example run by its own dev
server) behaves like one built with Default. If the person prefers PR 163's symmetric default, only this table, the
mirror and the D10 delta change.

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
        "left":  { "trigger": "press", "squeeze": "grab", "thumbstick-y": "move-panel", "thumbstick-click": "recenter-panel" },
        "right": { "trigger": "press", "squeeze": "grab", "thumbstick-up": "step-up", "thumbstick-down": "step-down", "thumbstick-right": "step-up", "thumbstick-left": "step-down", "button-a": "fire" }
      }
    }
  ]
}
```

- `id`: `c-` plus a random UUID; `name`: 1 to 40 printable characters, unique across user schemas and the built-in
  names; `basedOn`: optional built-in or user id it was duplicated from (information only).
- `bindings.<hand>`: keys must be inputs that hand has, never the right `menu` (system button); a missing key means
  `none`; values are a core action of the input's kind or an app action id (`APP_ACTION_ID`). The store cannot know
  which app declares an id, so any well-formed id is accepted. Checked with PR 163's `parseControllerMapping` plus the
  system-button rule.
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
- `controllerActions?: { id: string; label: string; kind: 'button' | 'axis' }[]`: at most 32; `id` matches
  `APP_ACTION_ID`, unique, not a core action id and not the editor-only choice `step`; `label` 1 to 40 printable
  characters. Errors name the entry, for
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

In `packages/runtime/src/index.ts`, where `__APP_HAND_POLICY__` is read (constructor): when
`__APP_CONTROLLER_MAPPING__` is present, hand it to `this.controllerActions.setMapping` (which parses it) before the
first frame. If it is invalid, log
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

**Where.** A Controllers group in the app Settings card (`ui/pages/app.js`), shown only when `isHeadset(sm) && !!sm.platform`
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

**Stage.** New `ui/features/hands/controller-mapping.js` renders two halves, Left controller and Right controller, each a callout
column on its outer side and the art on its inner side. New `ui/shared/controller-art.js` exports the SVG of the front view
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
- `controller-input`: a MODIFIED delta of "Controllers act through a replaceable mapping": the default equals the
  Default schema (left stick moves the panel, left stick press recenters it). All existing scenarios are kept; only
  "Default mapping" changes its outcome.

## Risks / Trade-offs

- [PR 163 lists the right `menu` as an input] -> the panel refuses it and shows it reserved; the runtime keeps
  accepting it for app code, where the system normally never reports it.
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
