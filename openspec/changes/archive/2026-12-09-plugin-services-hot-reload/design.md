## Context

What the code does today, after a bundled plugin file (for example
`embedded/plugins/publisher-webxr/src/local-service.mjs`) changes and Rebuild is pressed:

1. **Checks.** The `services` preparation entry (`panel.ts`, `preparations`) sees `embeddedServiceReadiness(...).needsBuild`.
   The entry is `exclusive`: `prepareFor` refuses while an app runs, another job is active, `pluginConsumers > 0`,
   a settings write is pending or a launch or preview is preparing.
2. **Components.** `setupEmbeddedServices` builds a new generation under `build/embedded/e-*/w-<random>/workspace`,
   verifies its output fingerprint (`installedFingerprint`) and writes `services.json`. Old generations stay on
   disk until cache maintenance removes them.
3. **Plugin services reload** (`refreshPluginServices`). It empties `packagers`, `publishers`, publication status
   and provider caches, compares catalog fingerprints and discovery snapshots before and after, and calls
   `discoverPackagers` and `discoverPublishers`. They resolve each bundled module through `serviceModuleFile` to the
   *new* generation and `import()` it. New generation, new path, new module URL: Node's ESM cache holds the old
   modules but never returns them for the new URL. Relative imports and bare imports resolve inside the new
   generation's own `node_modules`. The existing test "bundled rebuild recovers changed service inputs in its own
   logged job without restart" (`rebuild-components.test.ts`) already shows the new publisher answering in-process.
4. **`codeChanged`** compares the files the panel executed with the current discovery snapshot. It only finds
   changes for files at the same path, which happens for workspace-origin plugins (loaded from source) but not for
   bundled ones (the new generation has new paths). So the entry returns no restart for a bundled change.
5. **The restart.** The Rebuild dialog (`ui/features/console/rebuild-dialog.js`, `rebuildRestartsAfter`) restarts when the result
   asks for it *or* `/api/panel` reports `outdated`. `panelFreshness` scans the panel's own `src` folders and the
   `dir` of every found packager and publisher. For a bundled plugin that `dir` is the source folder under
   `embedded/plugins/...`, whose file is newer than the process start, so the page restarts the panel. The restart
   (`server.ts` `onRestart`) closes the server (stops a running host, drains maintenance), exits 75 in the
   development wrapper (which keeps the snapshot lease and starts the child again) or spawns a silent relaunch in the
   user panel, then the new process runs its startup preparation, loads every plugin service again and the page
   reloads.

Of that restart, after a components-only Rebuild, only two effects are needed: the new generation's services must be
the ones that answer (already true), and nothing from the old generation may keep running. The second is not true
today: `discoverPublishers` creates new instances, but the old instances are only dropped, never closed. The
Localhost publisher (`local-service.mjs`) keeps a loopback `http.Server` and module-level `instances` and `scopes`
maps. The new module has empty maps, so its first status read calls `ensureServer` and fails with `EADDRINUSE`
while the old server still holds the port. The same hidden leak already happens today when Run, Build, Package or
Preview prepares components (those paths swap without a restart). Other bundled services hold resources only within
one call: the Azure lease timer and CLI children live inside a publish, the headset packager's icon server inside a
build.

What else holds old modules:

- **Running jobs.** A publication or Build job keeps a reference to the old service object. The services entry is
  exclusive, so no such job can run during the swap.
- **Background status reads.** `publicationOf` starts `publisher.status` refreshes stored in `publicationStatuses`;
  `refreshPluginServices` clears the map, but a read already started still runs on the old object.
- **Managed panel tools** (`managed-tools.ts`) import from the generation with a `?xrbTool=` query. On a changed
  module identity `navigation()` invalidates the runtime: it closes the instance and marks it `sourceChanged`, which
  never starts again until a restart.
- **Per-call imports** (`delivery-runtime-setup`, `delivery-dependency-setup`, `hand-mesh-setup`, calibration, debug
  and hands tools) import per use with an mtime query: they already load the current generation.

## Goals / Non-Goals

**Goals:** after a Rebuild that changed only bundled plugin services, the new generation's services answer and the
panel does not restart; nothing of the old generation keeps running; every restart that is really needed stays;
the benchmark shows the gain.

**Non-Goals:** hot reload of workspace-origin plugins (they load from their source folder, whose module URLs do not
change, and Node cannot evict ESM modules), of the panel's own code, of native plugins or the host, or after a
workspace package install; a file watcher that rebuilds in the background (step 3 of the `rebuild-benchmark`
overview, later work).

## Decisions

### D1. Freshness judges the loaded generation, not the source folder

A found packager or publisher keeps where it was loaded from (`runtimeRoot` from `serviceModuleFile`). When it came
from a service runtime generation, `panelFreshness` scans the plugin folder inside that generation instead of the
source folder. A generation is immutable after its output fingerprint check (`installedFingerprint`, unchanged), so
it is never newer than its load. Whether the source moved on is already answered by the component fingerprint
(Rebuild needed notice), which stays. Services loaded from source (workspace origin, or no service runtime) keep
today's source scan. Panel code roots are unchanged.

*Alternative rejected:* keep the source scan and suppress `outdated` for one page load after a Rebuild. It would
hide a real panel-code change made during the Rebuild.

### D2. Only declared packages swap, and the swap closes what the old generation holds

A plugin package opts in with `xrBuild.reload: "in-place"` in its `package.json` (read without importing, like the
other `xrBuild` keys). Opting in promises that every service it exports either holds nothing between calls or
releases it in `close()`. The swap, inside the existing `refreshPluginServices` (still exclusive, still under
`changingPlugins`):

1. wait for publication status reads already started (bounded, 10 s; a read still running then counts as a failed
   swap, D4);
2. call `close()` on every old packager and publisher object that has one, in parallel, each bounded to 5 s
   (the bound `managed-tools` already uses);
3. run today's discovery against the new generation, with every freshness and integrity check unchanged.

If any old service came from a package without the declaration, the panel does not swap: the Rebuild asks for a
restart as today. The three bundled service packages declare it; `local-service.mjs` already has `close()` and also
forgets its `instances`/`scopes` entry when closed. A test pins that every bundled service package is declared, so a
new bundled plugin decides explicitly.

*Alternative rejected:* swap every service and rely on `close()` when present. Third-party bundled-path services
with a server and no `close()` would silently fail as the Localhost one does today.

*Alternative rejected:* an exported `dispose()` per module (the `rebuild-benchmark` overview sketch). The resources
belong to instances made by factories (`createPublisher`), not to modules; `close()` on the instance is what
`local-service.mjs` and managed tools already use.

### D3. Panel tools from a previous generation start again from the new one

In `managed-tools.ts`, a runtime whose module identity changed only because its bundled generation changed (same
tool link, owner `bundled:`, new runtime root) is closed (bounded `instance.close()`, as today) and removed, so the
next request starts it from the new generation. `sourceChanged` and `pluginRestartRequired` remain for
workspace-origin tools and route changes.

### D4. A failed swap falls back to a restart, never to the old generation

The old instances are closed in step 2, so the old generation cannot be kept. Any of these makes the Rebuild result
ask for a restart, with one log line naming the reason: a status read that does not settle, a `close()` that throws
or times out, a new module that fails to import, a factory that throws, or a service that existed before and is
missing after. A restart loads the new generation from a clean process, which is today's behaviour; if the new code
is broken it fails there with the same problem lines. Problems that also existed before the swap (a publisher not
configured) do not force a restart.

*Alternative rejected:* import the new modules first and keep the old services when an import fails. Services would
then run old code while the component receipt and the discovery revision describe the new generation, and every
integrity check that compares them would have to learn an exception.

### D5. In-flight jobs and locks

No change to admission: the services entry stays exclusive (no app, no other job, no plugin consumer, no settings
write), `withPluginServices` still refuses while `changingPlugins` or `preparingRebuild`, and `startPreparedJob`
still refuses new jobs during the swap. The only new wait is D2 step 1. Component locks (`services.lock`,
`operation.lock`) are released before the reload, as today.

### D6. What the person sees

The services entry logs `Plugin services reloaded in place: <plugin titles>.` and the step duration line
`plugin services reload: <s> s` (already written). The job result carries `pluginsReloaded: [...]` and no
`restart`/`restartRequired`. The Rebuild dialog shows the usual success with one extra line, "Plugin code loaded
without a restart", and closes as other successful Rebuilds do; `plugins-changed` and `projects-changed` events
(already sent) refresh lists in open pages. When D4 applies, the dialog restarts by itself as today, and its log
names why.

### D7. Both panels, with a switch back

The swap is on in the development and the user panel. The user panel uses the `whole` scope, so its component
rebuild is slower, but the restart it saves is the same. `XRB_PLUGIN_RELOAD=restart` makes every Rebuild that
reloaded plugin services ask for a restart, as today, for a quick way back if a plugin misbehaves after a swap.

*Alternative considered:* development panel only first. The swap path already runs in both panels today for Run,
Build, Package and Preview; this change makes it safer there too, so limiting it to development would not reduce
risk for the user panel.

### D8. Measurement

`rebuild-bench.ts` gains two step labels for case 3 (plugin file changed): `plugin services reload`, timed by
running the panel's own reload (`discoverPackagers` + `discoverPublishers` with the swap) against the benchmark
core and workspace, and once per benchmark run `panel restart`: a panel server started on the benchmark workspace,
timed from spawn to its first `/api/panel` answer after `loadInitialServices`. The number this change should improve
is case 3's Rebuild-to-usable time: components + restart today, components + reload after. Expected: the restart
term (several seconds plus a page reload) becomes well under one second.

## Risks / Trade-offs

- [A declared service leaks a resource it does not close] → the declaration is explicit and reviewed; the test for
  the Localhost publisher binds the same port after a swap; `XRB_PLUGIN_RELOAD=restart` is the way back.
- [Old generation modules stay in memory] → each swap leaves the old module graph in Node's ESM cache (it cannot be
  evicted). A development session of many Rebuilds grows memory by the size of the plugin modules per swap (a few
  MB); a restart, Update or panel code change resets it. Accepted; measured once in the benchmark output.
- [Module-level state in a plugin] → state outside instances (like `local-service.mjs` `instances`) is per module and
  starts empty in the new generation; the declaration promises nothing depends on carrying it over.
- [A late status read writes into the new cache] → the existing `generation` counter discards a read begun before
  the swap; step 1 also waits for it.
- [`codeChanged` bookkeeping] → `executedPluginCode` keeps entries of retired generations; the swap drops entries
  under the previous generation's roots so the map does not grow.

## Measured

`rebuild-bench.ts`, case 3 (plugin file changed), `XRB_REBUILD_SCOPE=units`, host step skipped, 3 runs, median, on
the development machine (Windows 11, Node 24.21, Defender real-time protection on):

| Step | Median |
| --- | ---: |
| application components (with the reload) | 29.6 s |
| plugin services reload (in place) | 8.4 s |
| panel restart (new process until the first `/api/panel` answer), once | 9.2 s |

Before this change, case 3's Rebuild-to-usable time was components plus a restart (about 9.2 s for the server and
then a page reload); after it, components plus the reload (8.4 s), and the page stays. The reload is not the
expected "well under one second": most of the 8.4 s is plugin discovery itself (each of the discovery snapshot,
`discoverPackagers` and `discoverPublishers` takes about 2 s on a built workspace, and one refresh runs about four
such passes). A restart pays the same in `loadInitialServices`, so the gain is the process start, the development
wrapper's restart and the page reload, not the discovery. Making discovery cheaper (one component freshness read per
refresh instead of one per pass) is a separate follow-up.

## Open Questions

Answered by the maintainer: on in both panels with `XRB_PLUGIN_RELOAD=restart` as the switch back (D7); a per-package
`xrBuild.reload: "in-place"` declaration (D2); no extra toast on a fallback restart, the log line says why (D4).
