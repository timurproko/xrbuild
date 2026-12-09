## Why

The `controller-input` change (PR 163) gives the runtime a typed, replaceable controller mapping: each controller
input of each hand is bound to a named action, and the runtime exports the lists of inputs and actions for a later
settings screen. Nothing lets a person choose or edit that mapping. Every headset app gets the same built-in default
unless its own code calls `setControllerMapping`, and an app cannot offer its own actions to a person who sets it up.

## What Changes

- **Workspace mapping schemas.** The panel keeps controller mapping schemas in the workspace, like the Hands and Run
  presets: three read-only built-ins (Default, Left-handed mirror, Trigger only) and any number of user copies that
  can be duplicated, renamed, reordered and deleted. Store: `<workspace>/config/controllers/mappings.json`,
  revisioned, locked and written atomically like `config/run/presets.json`.
- **Per-app choice in `app.json`.** `controllerMapping` names a schema by id and travels with the project, like
  `handPreset`. Unset or missing means Default. A bundled (read-only) app keeps the choice as a personal run setting.
- **App actions.** `controllerActions` in `app.json` declares the app's own actions (id, label, kind `button` or
  `axis`). They appear in that app's menus, filtered by kind, and reach the app as action events at run time.
- **Build stamping.** Every WebXR output of an app (Headset package, Browser preview, publication, source export)
  gets the resolved mapping baked into `index.html` next to the hand policy. The runtime applies it at start.
- **Controllers section.** For headset apps, the app Settings card gets a Controllers section: the schema choice with
  the shared presets menu, our own line drawing of the left and right controllers (front view plus a small side view
  for trigger and grip, one element per input), colour-coded callouts, and on each callout a menu of the actions that
  fit that input. The right controller's system button is shown as reserved and cannot be mapped.
- **Room for later.** The baked document names its schema and a content revision, so a later in-headset editor can
  layer per-device overrides over the baked mapping without changing this format.

Not in this change: the in-headset editor and on-device overrides; controller models; back or menu events; a live
highlight of pressed buttons from a connected headset.

## Capabilities

### New Capabilities

- `controller-mappings`: workspace mapping schemas, the per-app schema choice and app-declared actions, baking the
  resolved mapping into builds, and applying it at start.

### Modified Capabilities

- `control-panel`: a Controllers section in the app Settings card of headset apps (added requirements).
- `controller-input` (introduced by PR 163, not yet in `openspec/specs`): its default mapping becomes the Default
  schema. The MODIFIED delta is added once PR 163 is merged and finalized, because a delta needs the main spec it
  modifies (see design D10).

## Impact

- `packages/runtime/src`: new `controller-schemas.ts` (built-in schemas, editor slots, schema and app-action
  validation, conversion to `ControllerMapping`); `index.ts` reads the baked mapping at start; `controller-mapping.ts`
  default follows the Default schema.
- `packages/control-panel/src`: new `controller-mappings-state.ts` (store, REST actions, resolution) and
  `controller-mapping-document.ts` (stamping); `projects.ts` (manifest fields and validation),
  `project-run-settings.ts` and `embedded-source-refresh.ts` (bundled personal choice), `panel.ts` (routes, build,
  publication, export), `server.ts` (preview stamping, app payload), `package-staging.ts`, `source-staging.ts`.
- `packages/control-panel/ui`: new `controller-art.js` and `controller-mapping.js`; `app.js` (Settings section),
  `preset-menu.js` (read-only ids, no custom values), `design-system.css` / `design-system.js` and the gallery
  (`xrb-controller-map`), `DESIGN-SYSTEM.md`.
- Specs: new `controller-mappings`; added requirements in `control-panel`; later MODIFIED `controller-input`.
- Docs: `packages/runtime/README.md`, `docs/ui-components.md`, a new `docs/controller-mappings.md`, `README.md` line.
- Depends on PR 163 (`feature/controller-input`) being merged first; see design "Dependency on PR 163".
