## 1. Freshness follows the loaded service generation

- [ ] 1.1 Keep `runtimeRoot` on found packagers and publishers and scan the plugin folder inside that generation in `panelFreshness`, keeping source scans for services loaded from source and for the panel's own code, with tests for both kinds and for a panel code change.

## 2. Swaps close the previous generation's services

- [ ] 2.1 Read `xrBuild.reload` during discovery and refuse a swap (restart as today) when an old service's package does not declare `in-place`, with tests.
- [ ] 2.2 Before discovery, wait for started publication status reads (bounded) and close every old service that has `close()` (bounded, in parallel), with tests that `close()` runs once before the new factory and that a slow or throwing close falls back to a restart.
- [ ] 2.3 Declare `in-place` for the bundled publishers and the headset packager, make `local-service.mjs` forget its instance on `close()`, and add the test that a new Localhost publisher binds the same port after a swap and the guard test that every bundled service package is declared.
- [ ] 2.4 Drop `executedPluginCode` entries under the previous generation's roots after a swap, with a test.

## 3. Panel tools start again from the new generation

- [ ] 3.1 Close and remove a bundled tool runtime whose generation changed instead of marking it `sourceChanged`, keeping today's restart for workspace-origin tools and route changes, with tests.

## 4. Rebuild reloads in place and falls back to a restart

- [ ] 4.1 Return `pluginsReloaded` and no restart from the services entry after a successful swap, and `restartRequired` with one reason line after an import failure, a factory failure, a lost service or an undeclared package, with tests including that a changed publisher module's new code answers through the HTTP API with the same `instanceId`.
- [ ] 4.2 Keep the restart for workspace packages installed, workspace-origin executed code changed and panel code changed, with the existing tests still passing unchanged.

## 5. The dialog reports the reload, with a switch back

- [ ] 5.1 Show "Plugin code loaded without a restart" for a Rebuild result with `pluginsReloaded`, and do not restart, with `rebuild-dialog` tests.
- [ ] 5.2 Make `XRB_PLUGIN_RELOAD=restart` ask for a restart after every plugin services reload, with a test, and document the switch and the `reload` declaration in `docs/publisher-plugins.md` and `docs/development.md`.

## 6. The benchmark measures reload and restart

- [ ] 6.1 Add `plugin services reload` to case 3 and a one-time `panel restart` measurement to `rebuild-bench.ts`, and record before/after numbers in this change's design.
