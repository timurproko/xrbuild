# Per-app hand presets

## Why

The hand setup (skeleton provider, Transform, Display and the Mesh layer) is one global setting today, and the presets added to the
Hands page live only in one browser. Different apps need different hands: a launcher, a game and a showcase should
each start with their own, also when published or packaged for a device where the panel is not present.

## What Changes

- Hand presets move from browser storage to the workspace (`config/hands/presets.json`) with revision-safe saves.
  Browser presets are imported once.
- A permanent **Default** preset exists. It is today's global Hands values (the existing `config/hands/profile.json`),
  so nothing changes for existing apps. It can be edited, but not renamed or deleted.
- The Hands page edits the **selected preset**: the presets menu picks which preset the page shows, and every
  Transform, Display and Mesh change saves into that preset. Add preset copies the current preset under a new name.
- A preset also holds the **skeleton provider**, so two apps can use different hand sources. Provider calibration
  stays with the provider, outside presets.
- Each app gets a **Hand preset** choice on its Settings tab (Default or a saved preset), stored with its settings.
  The Settings tab is shown for every app.
  A preset that no longer exists resolves to Default.
- A run, publish or package resolves the app's preset once, at start, to concrete values. A running app keeps what
  it loaded even when the preset is later deleted.
- Apps opened from a running Launcher follow the Launcher's preset, not their own.
- Editing a preset on the Hands page reaches a running app live only when that run started with the same preset.
- Publishes and packages (including station packages) embed the preset's provider, Transform and Display values
  at build time and always run with them; later preset edits never change a built package. An app opened from a
  packaged Launcher uses the preset embedded in its own package. The Mesh layer (the optional drawn hand surface
  from a mesh plugin) is saved in the preset and used for runs from the panel; shipping it inside packages as a
  dependency is a separate later change.

## Impact

- Specs: `hands-module`, `control-panel`, `hand-postprocessing`.
- Code: `packages/control-panel/src` (new `hands-presets-state.ts`, `panel.ts`, `project-run-settings.ts`,
  `projects.ts`, `hands-live.ts`, mesh run configuration), `packages/control-panel/ui` (`hands-presets.js`,
  `hands.js`, `hands-adjustments.js`, `hands-postprocessing.js`, `app.js`), `packages/sdk/src` (manifest field).
- Docs: `docs/hands.md`, `docs/hand-adjustments.md`.
- No change to provider calibration.
