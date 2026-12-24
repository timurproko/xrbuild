# Design

## Decisions taken with the maintainer

- **Default preset** = today's global Hands values. Editable, never renamed or deleted. Apps without a choice, and
  apps whose preset is gone, use Default.
- **Hands page edits the selected preset.** No free-floating "custom" values any more.
- **Launch snapshot.** A run resolves its preset once at start. Deleting or renaming the preset later does not
  disturb the running app.
- **Live update only for the run's own preset.** Hands-page edits to preset X reach a running app only when that
  run started with X.
- **The skeleton provider is part of a preset.** Calibration stays per provider.
- **The app's choice lives on its Settings tab**, not on Develop.
- **Packages embed the preset at build** and always use it; a packaged Launcher's children use their own package's.

## Storage

- Default stays where the global values are today: `config/hands/profile.json` (adjustments at the top level,
  provider under `provider`, mesh under `postprocessing`). No migration, and every existing reader keeps working.
- Named presets: `config/hands/presets.json`, new module `src/hands-presets-state.ts` modelled on `hands-state.ts`
  (bounded size, validation, revision hash, atomic replace, an invalid file is reported and never reset).

  ```json
  { "version": 1, "selected": "default",
    "presets": [{ "id": "p-3f9a", "name": "Showcase", "provider": { "owner": "workspace:tracker", "id": "tracker" },
                  "profile": { "offsetMm": {}, "sizeFactor": 1, "appearance": {} },
                  "postprocessing": { "version": 1, "selected": null, "enabled": true, "settings": {} } }] }
  ```

  - `id` is random and stable, so a rename never breaks an app's reference. `default` is reserved.
  - `profile` holds only adjustment fields and is normalised with `handProfile()`; `postprocessing` is validated
    with `meshChoice()`; `provider` is `null` or a key accepted by `validHandProviderKey()`. A `null` provider
    follows the existing initial-default rule (exactly one installed enabled real source). Provider calibration is
    not part of a preset.
  - `selected` is the preset the Hands page shows and its own live session uses (workspace-wide, not per browser).
- One reader for both: `readHandPreset(core, workspace, id)` returns `{ id, name, provider, profile, postprocessing, missing }`
  and resolves an unknown id to Default with `missing: true`.

## API

- `GET /api/hands/presets` returns `{ presets: [{ id, name }], selected, revision }` (Default first, always present).
- `POST /api/hands/presets` with `{ name, from, revision }` copies preset `from` and selects the copy.
- `PATCH /api/hands/presets/<id>` with `{ name, revision }` renames; `DELETE /api/hands/presets/<id>` removes. Both
  refuse `default` (400). Deleting the selected preset selects Default.
- `PUT /api/hands/presets/selected` with `{ id, revision }`.
- `POST /api/hands/presets/import` with `{ presets, revision }` for the one-time browser import.
- The existing source, adjustment and mesh save routes write the **selected** preset: Default through the current
  `writeHandsState` path, a named preset through `hands-presets-state`. Same request and response shapes, same
  revision and conflict behaviour, so the two editors keep their save queues.
- A stale revision is a 409, as elsewhere.

## Hands page

- `ui/features/hands/hands-presets.js` drops localStorage and the "matches" logic. Menu: Default and saved presets with a check
  on the selected one; **Add preset** (always available; copies the selected preset, asks for a name, selects the
  copy); **Reset to defaults** (resets the selected preset's values, Mesh layer choice stays). Right-click:
  Rename, Duplicate, Delete; Default offers only Duplicate.
- Selecting a preset reloads the source picker and both editors from that preset (`applyPreset` is replaced by a
  reload). The presets icon also shows on the Setup tab, because Setup now edits the preset's provider. Changing the
  selected preset while a Hands session runs on another provider behaves like changing the source in the picker today.
- One-time import: when `localStorage['xrb.hands.presets.v2']` (or the legacy key through the existing
  `loadPresets` migration) holds presets, post them to the import route, then remove the local keys. Names that
  already exist get a numbered suffix.

## Per-app choice

- Field `handPreset`: absent or `"default"` = Default, otherwise a preset id.
- Workspace apps: `xrb-project.json` (`handPreset`), saved through the normal manifest save like `display` and
  `inputs`. Embedded apps: `ProjectRunSettings.handPreset` in `config/projects/<key>/run.json`
  (`validateRunOverrides`, `withRunSettings`).
- Apps page, **Settings tab** (`data-surface="components"`): today it appears only for apps with component
  groups; it becomes present for every app and starts with a **Hands** group holding the **Hand preset** select,
  built with `field()`, above any component groups. Options: Default plus presets by name. An unknown id shows as
  Default. Disabled while the app runs. It saves through the manifest or run-settings path, not the component
  parameter path.
- The id is validated for shape only; existence is checked at resolve time so deleting a preset never makes a
  manifest invalid.

## Resolving for a run, publish or package

- `resolveAppHandPreset(core, workspace, manifest)` returns `{ presetId, provider, profile, postprocessing, missing }`.
  `Panel.effectiveSelection()` uses it in place of the plain global profile and adds `handPresetId` to the
  selection. A missing preset runs with Default silently: no message, toast or log line.
- The hand source for the operation comes from the resolved preset's provider: `prepareHandInput()`,
  `resolveHandInput()` and `browserHandPolicy()` receive it in place of the global state's provider. A package
  freezes that provider in `xrb-app.json` as today.
- That one change covers native runs (`LiveHands` envelope), browser preview, publish (`publicationApp`) and
  packages (`stagePackagerInputs`, `portableHostConfig`): all read `selection.handProfile`.
- Mesh for a managed desktop run comes from the resolved preset's `postprocessing` rather than the global choice.
  Find the single place the mesh supervisor reads `meshChoice(state.raw.postprocessing)` for a run and pass the
  resolved value. Publishes and packages stay skeleton-only (existing rule "Excluded contexts remain skeleton-only").

## Running apps

- The run remembers `presetId` next to its `LiveHands`. A Hands-page save pushes to the live envelope (and the
  live mesh configuration) only when the saved preset id equals the run's `presetId`; otherwise the save reports
  "saved" without live delivery.
- Deleting or renaming a preset never touches a live envelope. After deletion the run keeps its values and no
  later edit reaches it (its id no longer exists).
- The Hands page's own live session uses the selected preset and follows selection changes.

## Launcher

- Running Launcher resolves Launcher's preset. Children reuse the host's captured hand source (existing rule:
  never open another one mid-run) and already receive `liveHands.envelope.profile` through
  `previewHandProfile()` (native Launcher documents and browser-preview children), so they follow Launcher.
  No behaviour change needed; a test pins it for a child that has a different `handPreset`.
- The same child started from the Apps page uses its own preset.

## Not in this change

- Shipping the Mesh layer with a package. Presets already store the Mesh layer and its settings so that a later,
  separate change can embed the preset's mesh plugin as a package dependency on build or export. This change only
  saves it in the preset and uses it for runs started from the panel.
- Inheritance between packages: by decision every package uses the preset embedded when it was built, also when
  opened from a packaged Launcher.

## Risks

- Two files hold presets (Default in `profile.json`, the rest in `presets.json`). The single reader
  `readHandPreset` hides this; no other code may read preset values directly.
- The editors' save paths now depend on the selected preset. A selection change while a save is in flight must
  finish that save against the preset it started with (the request carries the preset id).
