## Why

Windows packages need a per-app domain so assigned applications can use the Windows LocalLow layout while unassigned applications retain the Local Apps layout. Standalone host data should sit alongside unassigned apps.

## What changes

- Add a persisted optional Domain to App General and show the resulting Windows path.
- Freeze a distinct storage contract in new Desktop and station packages, using the Windows known folder for the selected layout and the stable package identity.
- Preserve panel overrides and legacy package contracts, and reserve the standalone host identity from unassigned packages.
- Refuse unsafe, inaccessible or foreign destinations. Extend installed-package capture to attest the current log in either new layout.
- Keep the workspace-wide setting available to existing configuration without applying it to new package builds.

## Capabilities

### New capabilities

- `windows-package-storage`: Domain assignment and the frozen Windows package and standalone-host storage contracts.

### Modified capabilities

- `control-panel`: App General offers Domain and retires the shared-folder control for new builds.
- `build-pipeline`: Windows package configuration freezes the new per-app storage identity while retaining legacy compatibility.
- `pc-checks`: Installed-package capture follows the launched package's storage contract without accepting an unrelated log.

## Impact

Control panel settings and packaging, the native Windows host, rig check, installed-package capture, documentation and tests. The active hardware baseline package and its cache are outside this change.
