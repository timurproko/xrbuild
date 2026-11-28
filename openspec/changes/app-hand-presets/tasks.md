# Tasks

## 1. Workspace preset store with a permanent Default

- [x] 1.1 `hands-presets-state.ts`: read, validate, revision, atomic write, invalid file stays reported; `readHandPreset` resolves Default and unknown ids.
- [x] 1.2 Preset routes: list, add (copy), rename, delete, select, import; `default` cannot be renamed or deleted; 409 on a stale revision.
- [x] 1.3 Tests for the store and routes.

## 2. Hands page edits the selected preset

- [x] 2.1 Source, adjustment and mesh save routes write the selected preset (Default through the existing path), carrying the preset id.
- [x] 2.2 `hands-presets.js`: server-backed menu with a check on the selected preset, Add preset as a copy, Reset to defaults, Rename, Duplicate, Delete; Default offers only Duplicate.
- [x] 2.3 Selecting a preset reloads Setup's source, Transform, Display and Mesh; the presets icon also shows on Setup; one-time import of browser presets.
- [x] 2.4 UI tests for the menu, selection reload and import.

## 3. Per-app Hand preset choice

- [x] 3.1 `handPreset` accepted in the manifest and in embedded run settings, shape-validated.
- [x] 3.2 Settings tab shown for every app with a Hands group holding the Hand preset select, disabled while the app runs; unknown id shows Default.
- [x] 3.3 Tests for saving and validation in both storage paths and for the select.

## 4. Preset used at start by run, publish and package; Launcher inheritance

- [x] 4.1 `resolveAppHandPreset` used by `effectiveSelection` for the hand source and profile; a missing preset uses Default without any message.
- [x] 4.2 Managed desktop runs take the Mesh layer from the resolved preset; publishes and packages stay skeleton-only.
- [x] 4.3 Tests: run, publish and staged package inputs carry the preset's provider and profile; a Launcher child with its own preset gets Launcher's profile, and its own when started directly.

## 5. Live edits scoped to the run's preset, and docs

- [x] 5.1 Runs remember their preset id; Hands saves deliver live only to a run started with that preset; deletion leaves the run unchanged.
- [x] 5.2 Tests for same-preset delivery, other-preset silence and delete-while-running.
- [x] 5.3 `docs/hands.md` and `docs/hand-adjustments.md`: presets, Default, provider per preset, per-app choice on the Settings tab, Launcher inheritance, packages embedding the preset, Mesh limits.
