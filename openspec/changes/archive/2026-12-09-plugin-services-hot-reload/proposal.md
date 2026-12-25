## Why

After a bundled plugin file changes, Rebuild prepares a new application component generation (about 17 s in the
development panel since `rebuild-changed-part`) and then the panel restarts. The three Rebuild changes before this
one (`rebuild-benchmark`, `rebuild-skip-current`, `rebuild-changed-part`) left "hot reload of plugin services" as the
next step. Reading the code shows that the Rebuild already imports the new generation's publishers and packagers in
place (`refreshPluginServices`), because each generation lives in its own folder and so has new module URLs. The
restart that follows is decided by the browser: `/api/panel` reports the panel `outdated` because it compares the
plugin's *source* folder with the process start time, not the generation the panel loaded. That restart also hides
a real hazard: the old generation's service instances are never closed, so the Localhost publisher's loopback
server stays bound to its port and the new instance cannot open it.

## What Changes

- Freshness judges what is loaded: a bundled service loaded from a service runtime generation no longer makes the
  panel `outdated`; the panel's own code, workspace-origin plugins and services loaded from source still do.
- A swap releases what the previous generation holds: before the new services are created, the panel waits for
  status reads on the old services and closes every old service that has `close()`. Only plugin packages that
  declare `xrBuild.reload: "in-place"` are swapped; the bundled publishers and the headset packager declare it.
- Managed panel tools loaded from the previous generation are closed and start again from the new one, instead of
  asking for a restart.
- A Rebuild whose only loaded-code change is bundled plugin services ends without a restart, says in its log and
  dialog which services were loaded in place, and the panel instance stays the same. Anything that cannot be
  swapped (undeclared package, import or factory failure, workspace packages installed, panel code changed, a
  workspace-origin plugin's executed code changed) keeps today's restart.
- `XRB_PLUGIN_RELOAD=restart` restores today's always-restart behaviour in either panel.
- The Rebuild benchmark measures the in-place reload and, once, the panel restart it replaces.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Rebuild loads changed bundled plugin services in place; the Rebuild status-bar scenario keeps
  the restart only where it is needed; the benchmark reports reload and restart time.

## Impact

- `packages/control-panel/src/panel.ts` (services preparation entry, `refreshPluginServices`, `panelFreshness`),
  `panel-freshness.ts`, `publishers.ts`, `packagers.ts`, `managed-tools.ts`, `server.ts`.
- `packages/control-panel/ui/features/console/rebuild-dialog.js` (result presentation).
- `embedded/plugins/publisher-webxr`, `publisher-azure`, `platform-headset/packager` `package.json` declarations;
  `publisher-webxr/src/local-service.mjs` keeps `close()` and forgets its instance on close.
- `packages/control-panel/test/fixtures/rebuild-bench.ts`, tests in `rebuild-components.test.ts`,
  `rebuild-dialog.test.ts`, `panel-freshness` and `managed-tools` tests.
- Docs: `docs/publisher-plugins.md` (the `reload` declaration and `close()` contract), `docs/development.md`.
