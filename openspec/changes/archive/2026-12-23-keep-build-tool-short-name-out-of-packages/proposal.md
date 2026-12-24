# Proposal

## Why

A review of a packaged Station app found no visible build-tool name, but found the short name `xrb` on its own in four
places: the host and two plugin libraries read their folders from a configuration key named `xrb`, a plugin library's
type names carried `XrbHost`, a bundled library exported `XrbOrtWrapperConfigure`, and the app's script kept a fallback
that read `xrb-preview-*` launch parameters. The package check missed all four, because its marker rule matches only
the joined forms such as `xrbuild`, `xrb-` and `xrb_`. A package or an exported project should carry no build-tool name
at all, and CI should catch a regression on the pull request that causes it.

## What Changes

- The host and the provider session pass each plugin its folders, debug image setting and view under the configuration
  key `host` instead of `xrb`.
- The native plugin SDK header tags each struct `App*` behind its unchanged `Xrb*` typedef. A C++ plugin's mangled
  names carry the struct tag, so plugin binaries no longer carry the name. The ABI's layout, symbols and version do not
  change.
- The app runtime reads and writes only the `app-` launch parameters and listens only on the `app-preview-projection`
  channel. The panel, which is never shipped, keeps writing the earlier names next to the new ones when it launches an
  app still built with the previous SDK.
- The package and source check treat the short name on its own as a build-tool marker where a build carries it as a
  name: a quoted string, key or member, a camel-case word, a whole string in a binary, or a word of a file name. The
  same letters inside another word or among compressed bytes stay allowed.
- The public build CI job also scans each produced ZIP after the target wrote it, and its negative fixtures plant the
  short name as a library export and as a JSON key.

People using xrbuild notice no change in the panel. A packaged app no longer carries the name. Plugins outside the core
that read the `xrb` key read nothing until they read `host`, and an app's copy of the runtime keeps the old names until
the app is rebuilt.

## Capabilities

### Modified Capabilities

- `build-pipeline`: the leak gate finds the short name on its own.
- `ci-build-gate`: CI scans each produced archive and plants the short name in its negative fixtures.
- `app-runtime`: built apps carry only the `app-` launch names.

## Impact

`native/host/src/main.cpp`, `native/provider-session/main.cpp`, `native/plugin-sdk/include/xrb_plugin.h`, the embedded
hands plugin test, the runtime's launch helpers, `packages/control-panel/src/launch-aliases.ts`,
`packages/control-panel/src/delivery-scan.ts`, `packages/control-panel/src/delivery-gates.ts`, the reviewed
prerequisite producer pin, the public build fixture, their tests, and the documents `docs/confidentiality.md`,
`docs/ci-build-gates.md`, `docs/hand-provider-sessions.md` and `packages/runtime/README.md`.
