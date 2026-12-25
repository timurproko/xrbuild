## Why

On desktop, one Run presets menu covers the whole first Settings block. On Headset, Display used the Headset Run
presets menu while Controllers had a separate Controller schemas menu. A person had to save and choose two kinds of
preset for one setup. The Headset block should have one preset system too.

## What Changes

- Headset Run values gain `controllers`: both controllers' bindings, in a schema's shape. The block's one Run presets
  menu saves, applies, marks Custom and resets them with the rest of the Headset settings.
- Display > Controllers loses its Controller schemas menu. A binding edit is a Run edit, so it shows as Custom
  and can be saved as a Headset Run preset.
- Without saved bindings, the drawings show the app's own mapping: the schema its `controllerMapping` names, or
  Default. The app's own mapping is not changed by the panel any more.
- Publish, Build and Export of a Headset app stamp the bindings its Headset Run settings carry, named after the
  applied preset or Custom. Without saved bindings they stamp the app's own mapping as before.
- On the first panel start after this change, a workspace that kept a controller schema store copies each schema it
  lists, built-ins included, into the Headset Run presets once. An app's own Custom mapping is not copied, nor a
  schema whose bindings a Headset preset already carries. Existing Headset Run presets are unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `controller-mappings`: Headset Run values carry the bindings, the schema menu and its cached-menu rule are
  removed, delivery stamps Run bindings, and saved schemas are copied once into Headset Run presets.
- `control-panel`: Headset Run payloads may carry controller bindings, and the Controllers section saves edits to
  the app's Headset Run settings instead of a schema.

## Impact

- `packages/control-panel/src/portable-run-values.ts`, `controller-mappings-state.ts`, `panel.ts`,
  `controller-presets-copy.ts`, `run-settings-api.ts` and `server.ts`.
- `packages/control-panel/ui/features/hands/controller-mapping.js`, `ui/features/apps/run-params.js` and its `run-params/`
  folder, `features/apps/detail.js` with `detail/run-overrides.js`, `features/apps/workflow/save-settings.js`,
  `ui/features/settings/sections/controllers.tsx` and `ui/pages/style.css`.
- The controller schema REST routes stay in place; nothing in the panel writes them now.
- `docs/controller-mappings.md` and `README.md`.
