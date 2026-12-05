## Why

A built package still carries the build tool's name: plugin DLLs are `xrb_*.dll` with `xrb_*` entry points, and the
host is built as `xrb-host.exe` (renamed in the package, but about 25 of its strings still name the tool: process
objects, window class, data folder, log file, PDB name). The leak gate lets these through as a temporary, reviewed
exception. The host already understands a neutral convention (`app_*.dll`, `app_plugin_query`, `app_*_create`), used
by source export, so the shipped binaries can drop the old names without a third convention.

## What Changes

- Core and embedded plugins, and the SDK's test plugins, are built as `app_<name>.dll` exporting `app_plugin_query`
  and `app_*_create`. The host loads `app_*` first and still accepts `xrb_*` for this change only, so private
  plugins can move in their own pull request without breaking anyone in between.
- The host is built as `app-host.exe`. Its mutex, event, pipe, window class, environment variable, page messages and
  PDB name are neutral. A packaged app keeps logs and browser cache in its own folder under `%LOCALAPPDATA%`; the
  development panel keeps its existing folder. Compatibility aliases for apps built with an older SDK
  (`__XRB_HOST__`, `__XRB_HAND_POLICY__`, `x-xrb-mesh-*`, `xrb-icon`, `xrb-app.json`) stay as exact reviewed names
  until the follow-up removes them.
- The panel, Desktop packager, app-icon renderer, helper processes and their callers use the new names together;
  the producer pin and host runtime version change, so an existing machine rebuilds the host once.
- The leak gate drops the host-image exception. An `xrb_*` plugin DLL in a package is reported in job output as a
  deprecated name until the follow-up change removes the fallback and that exception.

Out of scope: the private repository's plugins and Station packager (their own pull request), and the follow-up
that removes the `xrb_*` fallback and the plugin DLL exception once every repository builds `app_*` names.

## Capabilities

### New Capabilities

### Modified Capabilities

- `build-pipeline`: the leak gate's host exception is removed and shipped runtime binaries use neutral names.

## Impact

Native host, provider-session helpers, plugin SDK and embedded `input-hands` plugin; control panel host build,
packaging, delivery scan, prerequisite pins and hand-session helpers; Desktop packager and app-icon renderer; CI
paths; docs and tests that name these files.
