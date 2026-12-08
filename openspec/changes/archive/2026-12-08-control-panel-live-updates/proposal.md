## Why

Working on apps day to day in the control panel showed a set of rough edges: Run settings lived in several places,
pressing Run moved the card, conflicting jobs were refused, the scene cursor was one global choice, menus could hide
under scrollbars, and a package's loading bar could go back. This change brings those live updates together.

## What Changes

- Run presets in a workspace store, one RUN section on every tab, a Run dialog; Build packages from a preset.
- Run keeps the Build or Publish tab and runs the Run tab's platform once every platform save has landed.
- Conflicting jobs wait in a queue, start by themselves in order and can be cancelled.
- The scene cursor becomes a per-app MOUSE setting: Cursor with Ring and a Dot switch, Scale 1 to 5, applied live,
  packaged for Build and Export; System is drawn in the scene on a panel display; every scene cursor sits on the
  surface under it.
- Settings: collapsed sections as tabs in a saved order, one-line summary chips with a … chip, four switch states,
  menus and dropdown lists in the top layer above overlay scrollbars, Setup never a plain disabled button.
- Job dialogs: a sentence describing the activity, grouped fixed-column progress, short failure summaries, Retry only
  after a failure; a version already packaged asks Cancel or Delete; the gear menu reads Export ZIP… and Open JSON….
- Host info carries `appVersion`; the mesh loading bar only rises.
- Exports and Desktop packages carry the app's name; UI Kit controls rest on one base plane.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Run presets, Run keeping the tab, the job queue, per-app cursor settings, Settings tabs, chips,
  switches, menus in the top layer, Setup checking, job dialogs, the version question and the gear menu labels.
- `scene-cursor`: per-app cursor with Dot and Scale, System drawn in the scene, cursors on the surface under them.
- `app-runtime`: host info `appVersion`.
- `hand-postprocessing`: a mesh loading bar that never goes back.
- `source-export`: export names and the Run settings it packages.
- `ui-kit-themes`: controls on one base plane.

## Impact

Control panel page and server (`packages/control-panel`), the runtime (`packages/runtime`), the native host
(`native/host`), the Desktop packager and source export, and the UI Kit controls. The reviewed producer fingerprint
and the audited setup resources are re-pinned with review notes.
