# Proposal

## Why

Every packaged app kept its saved data and logs in its own folder directly under the user's local app data, and the panel kept all runs' logs in one folder that the next run replaced. Visitors' saved choices were scattered, and a second app's log replaced the first.

## What Changes

- Packaged apps keep their data in one shared folder, `%LOCALAPPDATA%\<folder>\<package ID>`. The folder name is a workspace setting (blank means Apps), checked at Build and carried in the package's `app.json`.
- The host reads only that name from `app.json` before it chooses its data directory, then moves the app's earlier folder in whole. An existing target or a failed move leaves the earlier folder untouched and in use.
- Panel runs write host logs to `<workspace>\logs\apps\<app id>\` and the panel writes its own log to `<workspace>\logs\panel\`. Browser caches stay in the panel's local data folder.

## Capabilities

### Modified Capabilities

- `build-pipeline`: A package names its shared data folder in its frozen host configuration.
- `control-panel`: A workspace setting for the folder, and workspace-local logs.

## Impact

Native host startup, package configuration, Settings, the PC check script's log reader and the docs that name log paths. Cloud logs and GPU instrumentation are out of scope.
