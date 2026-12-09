## Why

Working through a full app run, publish and Station build in the development panel turned up a set of rough edges:
preparation failures that could not be closed or read, settings changes and Publish clicks with no visible response,
Run refused while plugin services reloaded, a run showing the wrong version, buttons shallower than the dial, Rebuild
all buried in the header menu, an unclear package-gate message, and an Azure publisher with a second switch that was
on for everyone.

## What Changes

- Fresh worktrees install the native libraries they need; a failed development preparation shows its real error in a
  closable dialog with a copyable log, and the card it leaves can reopen that log.
- The design gallery shows preparation and failure as a Dialogs case; the Install dependencies case loses its Progress
  group; an open job log keeps the same spacing below as at its sides.
- The Apps page never shows an empty project list while projects load, and says why when they cannot be loaded.
- A plugin change that takes time shows a spinner at the right of its settings heading; Run and preview wait for a
  plugin services update instead of refusing.
- A run reports the package version the Build tab shows.
- UI Kit Button caps stand 17 mm, as deep as the Dial.
- Rebuild all moves from the header menu to a permanent More menu (vertical dots) at the left of the status bar.
- Publish and Update disable themselves with a spinner the moment they are clicked, and keep their name while the
  publisher is checked.
- A build-tool marker in a shipped file's name says to rename the file or remove a leftover.
- A plugin can declare that it starts disabled; Azure does, and its publisher follows the plugin switch with no switch
  of its own.

## Capabilities

### New Capabilities

### Modified Capabilities

- `control-panel`: preparation failure, project list, plugin saving spinner, Run waiting, run version, More menu,
  Publish feedback, plugins off by default.
- `ui-kit-themes`: Button cap depth.
- `azure-publisher`: off by default through the plugin switch alone.
- `build-pipeline`: marker-in-name finding.

## Impact

`packages/control-panel` (ui and src), `packages/runtime` (UI Kit button), `embedded/plugins/publisher-azure`. Plugin
preferences gain an optional `enabled` list; manifests gain an optional `enabledByDefault`.
