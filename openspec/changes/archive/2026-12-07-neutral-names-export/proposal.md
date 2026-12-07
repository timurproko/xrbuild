## Why

Every native source export fails at "verify source": the host still carries reviewed legacy `xrb` names
(`xrb_*.dll` discovery and exports, `xrb-app.json`, `__XRB_HOST__`, `__XRB_HAND_POLICY__`, `x-xrb-mesh-*`,
`xrb-icon`), and the private tracker DLL is still built with `xrb_` module and export names. The strict source scan
allows no branding exception, so both binaries always fail. The person confirmed there are no older apps, packages
or plugins to support, so the compatibility window from `neutral-runtime-names` can close now.

## What Changes

- **BREAKING** The host loads only `app_*.dll` plugins exporting `app_plugin_query` and `app_*_create`, reads only
  `app.json`, publishes only `__APP_HOST__` / `__APP_HAND_POLICY__`, sends only `x-app-mesh-*` headers and uses only
  the `app-icon` query and ready message. No fallback and no migration. The host runtime version is bumped so every
  machine rebuilds the host once.
- **BREAKING** The hand-mesh runtime receipt is `.app-hand-mesh-runtime.json`; the old name is no longer read.
- The leak gate loses `HOST_COMPATIBILITY`, `DEPRECATED_ABI`, `deprecatedPluginName` and its warning, so Build scans
  shipped files exactly as strictly as Export. The strict source rule stays unchanged.
- Paired private pull request (`timurproko/.xrbuild`, branch `fix/neutral-names-export`): the tracker, stereo display
  and Station platform plugins are built as `app_*` with `app_` exports and neutral shipped strings; tracker payload
  declarations and hashes are regenerated; the mano and soma hand-mesh plugins use the new receipt name. Both pull
  requests must merge together.

## Capabilities

### New Capabilities

### Modified Capabilities

- `build-pipeline`: the leak gate has no host or deprecated-plugin exception, and the host has no `xrb_*` fallback.
- `source-export`: a native hand export with the real host and a provider passes strict verification.

## Impact

Native host (`plugins.cpp/.h`, `main.cpp`, `host_info.cpp`, `cef_client.h`, `page_channel_compat.h`,
`packaged_mesh.cpp`), plugin SDK header and legacy tests, source-export native tests, embedded input-hands tests;
control panel `delivery-scan.ts`, `delivery-gates.ts`, `host-runner.ts`, `hand-mesh-runtime.ts`,
`plugin-payload.ts`, host runtime version; README, docs and specs that name the old names; the tests that cover them.
Another open task (`feature/xrbuild-live-updates`) also touches the native host config, so one of the two rebases.
