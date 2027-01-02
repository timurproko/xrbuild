# Development

Runs three.js web apps on 3D displays with hand input, and packages them for station platforms. The **core**
(engine) is the host, plugin ABI, SDK, ui-kit and control panel. Displays, inputs, platforms and packagers are
providers behind abstract contracts; every concrete integration is a plugin. Reviewed public modules may live in the
core-owned `embedded/` workspace; generic engine code stays independent of concrete integrations. Authorized developers separately clone a
private development **workspace** at the ignored `.xrbuild/` path (see [Workspace](#workspace)). It owns its Git
history and documentation; read its `docs/` and each affected plugin's `DEVELOPMENT.md` before private edits. Ordinary users use `XRB_HOME`, else `%USERPROFILE%\.xrbuild`; explicit
repository-development commands or the separate XR Build Dev Start-menu shortcut select this checkout's `.xrbuild/`. The plan lives in OpenSpec (`openspec/specs/`, `openspec/changes/`); a pull request that carries a change follows [OpenSpec pull requests](openspec-pull-requests.md).

Related: [Confidentiality](confidentiality.md) for what must stay out of this repository, and
[Private workspace](private-workspace.md) for the ignored `.xrbuild/` clone.
For session setup and handoff, see the [working-mode playbook](working-mode.md).

## Module boundaries

Cross-package source and tests import only a package name and one of its declared `exports`, never another
package's `src/` or `test/` path. Add the narrow owning entry and a `workspace:*` consumer dependency before using it;
refresh the lockfile with pinned pnpm and disabled lifecycle scripts. Test helpers use `./testing`, not production
entries. `tools/module-boundaries` checks static/dynamic/type imports, URLs and core-joined package paths in CI.
Listed data reads (vendoring, serving assets, fingerprints and fixture bytes) require an explicit reason; they do not
permit loading code. There is no import baseline or pruning escape hatch: every boundary violation fails CI.

Published entries:

- Runtime: the documented app, React and UI entries; `@app/runtime/core` is core-only, and `/testing` holds shared
  protocol/recording/hand-analysis fixtures. Templates and embedded apps never use `/core`.
- Deprecated SDK, React and UI Kit: their compatibility entries plus `/testing`; charts: root and `/testing`.
- App icon: root; Desktop package: root and `/testing`.
- Control panel: `/packaging`, `/dev` and `/testing` (no executable root import).
- Tools: dev-panel selection, `/preparing` and `/cli`; embedded-tools CLI; fetch-deps and `/native-deps`; vendored
  root, `/stage` and `/manifest`; name-guard; public-history; worktree; panel-bootstrap root, `/update`, `/selection` and `/owned-storage`.

`panel-bootstrap/owned-storage` is dependency-free filesystem machinery, not deletion authorization. Its callers
must first prove ownership and acquire the owning lease. Inventory never follows links or reads file contents;
removal preflights the full tree, revalidates identities on retries, supports Windows extended-length paths and
reports confirmed logical bytes separately from partial or unknown inventory sizes.

Shortcut bootstrap remains dependency-free before installation: it owns launch selection internally and dev-panel
re-exports that published selection. Bootstrap dependency checks understand subpath-only service packages.
Plugins use the separately versioned and pinned [plugin API](embedded-extensions.md#published-plugin-api), not these
core internals. Core and embedded dependency graphs remain separate. Embedded-owned tests belong with their owner;
page integration coverage must not be dropped merely to satisfy the boundary check. Debug and hand-input owners
have explicit package test scripts, discovered by the embedded lane without enrolling them in the core workspace.
Project integration tests anchor a resolver at the promised plugin API filename, then resolve published core testing
entries by package name; the API package declares the React testing dependency. They never guess implementation paths.
Mixed declaration/launch/publication checks assert the same data contract on both sides; provider behavior runs in
its owner's suite and core staging/discovery/runtime behavior remains in core tests. Owner integration suites can
launch the panel package's `test:serve` fixture CLI on an isolated loopback port and exercise its real public HTTP
routes. Debug tests load the real `/charts/index.js` browser entry through a loopback-only ESM loader; calibration
browser tests still mount the real panel page. No module bridge, source-path import or plugin API addition is used.

### Run settings: one saved choice, one admitted snapshot

The panel owns an app's Run settings. `src/run-local-settings.ts` keeps the active Run platform (the slot) and the Debug
overlay switch as earlier versions saved it (the app's own choice while its values hold none), `src/portable-run-store.ts`
the values per platform and the named presets. Each has its own revision, and a
write with an old one gets 409. Routes are in `src/run-settings-api.ts`:

| Route | Purpose |
| --- | --- |
| `GET /api/projects/:id/portable-run` | The view: platform, values, matching preset, presets, revisions and a `receipt` |
| `PUT /api/projects/:id/portable-run` | `write`, `clear`, `apply` (a preset) or `monitor` (a picked screen) |
| `PUT /api/projects/:id/active-run-slot` | The Run platform |
| `PUT /api/projects/:id/portable-run/overlay` | The Debug overlay switch, a Desktop value written over the working revision |
| `PUT /api/portable-presets` | Add, overwrite, rename, delete, order, or restore a shipped preset of a platform |

`POST .../run` and `.../preview` take that receipt, not values. `src/run-operation-snapshot.ts` compares it with what is
saved now, resolves Hands, display, screen, Debug and plugin owners once, and freezes the result before a job starts. A
waiting job keeps those values and checks again that what they need is still there from the same owner. A changed or missing
one is an error with its name, never a substitute. Every consumer takes values from the snapshot, not from a second read.

A chosen screen is saved as a slot; `src/run-local-bindings.ts` keeps which physical display it is on this machine, as a hash
of its device path that no page, log, package or command line ever gets. The start proves it again. The native host
(`native/host/src/builtin_placement.cpp`) checks it before it creates, shows and loads anything, and answers with one
`@monitor-placement` line; `src/host-runner.ts` keeps the run `starting` until that line and gives up after 10 seconds. A
Browser run (`src/preview-browser.ts`) opens on the empty `ui/pages/preview-hold.html`, which gets the app's address only once
`src/preview-window.ps1` finds that window on the chosen screen, moving it there first when the browser opened it on another screen. A host older than this cannot answer: rebuild it.
A Browser launch that is refused says which step failed (monitor gone, window never appeared, more than one window, window on
another screen, browser search timed out, browser exited, browser program could not start).
Every Play on Browser, Desktop and Headset runs through one launch (`src/features/run/launch-sequence.ts`). A press is
noted when it reaches the panel, before any background wait: a second press while another is on its way to the door or is running
unqueued is answered there with `launch-in-progress`, and Stop cancels every press still on its way. The launch lock itself is
taken at the route's door, before the body, the run settings or any screen is read. The one exception to a refusal is the same
Play (same platform, mode, token, connection and options) repeated while its launch still waits in the job queue, which attaches to
that job. Options are compared as the request states them, except the Desktop eye marker, which counts only as admitted (a Debug Tests launch of a test copy), and a Headset Play
that names an attempt is one-use, so it is never a repeat. A repeat whose job has started, ended or differs is refused, never started as a new Play.
Stop ends the launch at any step (including before its door, admission and the queue) and answers when the launch's own work has
ended; the lock stays until the run's shutdown (host, Dev server, browser profile cleanup, mesh child, projection and controller
cleanup) ends. A launch stopped while its plugin update runs, and a Stop that cancelled a Play before its door, answer only once the
shared plugin scan ended. Stop fails, naming what it could not show ended, when a Dev server process, the preview browser or a mesh child is still there; a Dev kill that found survivors before Stop, a Browser profile whose process query failed, and a mesh child that
did not drain are each reported by the next Stop, once, after the rest of the shutdown ended. The Dev server's processes are listed from the launch on (each kept with its id and start time; looks never queue, at most one runs and one waits) and again just before the end. Each process's start time is read from the process itself (100 ns, by `GetProcessTimes`), the clock a later handle check reads. Stop and the root's own exit run one retirement with one deadline: the root is ended through the child handle the panel holds (no tree kill and no kill by id), and every other member is ended through a process handle whose start time is compared with the one first seen and then terminated and waited on through that same handle, so an id another program took is left alone. A process is adopted as a member only when its parent was seen alive and verified in the same list; a child whose parent is already gone is never adopted or ended, and the tree is reported as unconfirmed. Descendants that appear during the retirement are found by the same fresh lists and ended too. A last look that is already running is awaited (up to the deadline plus the backstop) before the root is signalled, and the root is signalled even when that look spent the whole deadline; member reads and member ends are not started once the deadline has passed, and they carry the remaining budget as their own timeout, so they are expected to report by it but are not guaranteed to; Stop waits for each command to report its end, with a short backstop for one that never reports, and waits once more, for one confirmation interval, for any command it gave up on before it answers; one still running after that is not joined, so Play can reopen beside it. A member whose end failed or timed out stays a survivor even when a later list no longer shows it. A root that no list ever showed has no start time to bind to, so its tree is reported as unconfirmed, never as clean. A failed or partly unreadable process list is never cleared by a later good one: the tree is then reported as unconfirmed, as it is when the list cannot be read at the end. Each Play's plugin scan is kept with its own request, so Stop waits only for the scan of the Plays it cancelled, and a browser whose exit is not yet reported is not called ended, since that exit registers its profile cleanup. The shutdown's failures of every owner, and a Dev failure kept earlier, are reported together. Known limit of this polling tracker, until the standalone launcher takes over Dev processes: a Dev root that starts an intermediate process which starts a grandchild and exits between two polls leaves no row naming the intermediate, so that grandchild can survive a Stop that reports clean; an unreadable or reused root id can hide descendants the same way.
Every Stop, including the fullscreen preview's close button, joins the one shutdown already running,
and a Play waits for that shutdown to end, so a new run does not start while the old run's explicit Stop still reads or clears its scope. Dev retirement that starts by itself (a failed start, or the run's own exit) is not joined by Play, and a retry can start beside it.
No browser is started for a launch stopped during its engine and profile setup. Cancel in Jobs answers at once and ends the launch that job belongs to; it
stops the runner only if that launch reserved it (passed the runner's busy check). A build the launch only borrowed from an
independent Build is left running. A failed launch writes one panel log line:
`<platform> launch of <app> failed at <step> (<step> <ms> ms, ...): <reason>: <message> | <evidence lines>`. A refusal that comes
before the launch reaches its door (plugin discovery, project lookup) is answered by that step and writes one line
`<platform> launch of <app> failed at dispatch (dispatch <ms> ms): <reason>` with the app name on one physical line. A launch
handed to a job splits its time into queue (until the job began), prerequisites (until its body began) and the body's own steps.
A launch ended by Stop says `The launch was stopped` on every platform.
Every Browser launch, on the primary screen too, waits for whichever comes first: the window, the started browser's exit, or Stop. An exit ends the window search at once, so the refusal comes in about a second, and a Play's one failure line carries the exit code, lifetime, whether XR Build is elevated and the browser's last error lines, clipped to its size limit, while its own panel log line (`Browser ended before its window appeared: <exit>`) names only the exit. A caller without such a summary gets the full detail in that line. Stop during the browser's engine and profile setup is checked right before the spawn, so no browser starts for a stopped launch. A Stop whose tree or browser kill cannot be confirmed (the kill command failed, or a process was still there after 5 s) finishes the rest of the shutdown and then fails, naming what it could not confirm.
Each Browser launch starts the browser with a fresh profile, `xr-build-preview-<uuid>` in the temp folder. When the browser
exits, the panel ends whatever still runs with that profile (under any program name), waits up to 10 seconds for it to
exit, since its open files keep the profile, and then removes it. A profile that still cannot be removed is named in one
panel log line, and a later Browser launch removes it: each launch removes the profiles no running process names on
its command line, never one of this panel's running previews, and logs one line for those it could not.

On the page, `ui/shared/models/run-settings-state.ts` holds the served view with the edits still being saved, writes them one at a time and
hands out a receipt only when nothing is pending. `project.served` is the app as the panel sent it; `project.manifest` is that
with the shown platform and Run values over it. Save only what `savedManifest` returns, so shown Run values never enter the
app's files. A tab or a run saves no platform: a press on Run saves the slot, a press on Build also saves the build target. A
platform a plugin declares with its own fields has no slot or presets; its fields stay in the app's manifest.
`test/run-operation-api.test.ts`, `test/run-operation-snapshot.test.ts` and `test/run-settings-state.test.ts` cover this.

### Fast Run/preset model tests

Pure modules decide the panel's Run fields, preset choices, summary chips, feature tabs, per-surface platform choice/order
and queued settings saves (`packages/control-panel/ui/shared/models/run-model.ts`, `run-preset-model.ts`,
`platform-state.ts`, `settings-save-state.ts`, with `run-parameter-summary.ts` and `platform-order.ts`). They take
supplied data and return data and effects. The page consumes them through thin adapters:

- `settings-writer.js` performs queued settings saves.
- `run-presets.js` is the one Run presets menu in the Runtime card header, over `run-settings-state.ts`: choose, save,
  overwrite, delete and reset. It opts the shared `preset-menu.js` into `bound`: a row or Save dialog acts on the list it
  showed, with that list's revision, even when a newer read lands first, so a list changed elsewhere is refused.
  The view includes shipped presets (`src/portable-run-builtins.ts`) in the saved order with the workspace's own presets.
  Save to uses that same order. Saving over a shipped id keeps its name and position and writes an override in the Run
  library. Apply reads the effective values at the accepted library revision. Restore shipped preset removes the override
  without changing the app's working values or the library order.
  `test/run-preset-adapters.test.ts` drives it on a page stand-in; `test/run-preset-wiring-browser.test.ts` holds a
  refresh and changes the list from a second client. `test/run-settings-view.test.ts` covers which preset is checked.
- `run-page-model.ts` turns the platform's Run declaration (its registry owner comes from the served
  `platformRunOwners`) into the GENERAL fields, edits and their effects, and the settings sections (MOUSE, HANDS, DEBUG,
  RENDER) its tab conditions show; a switch with `placement: 'render'` (Sync render with tracking) sits in RENDER, or with GENERAL's
  switches where the platform shows no RENDER. `ui/pages/app.js` draws them into the Runtime card and the separate Application
  card from the same Run platform.
  Dev server is the only Run choice the browser keeps. `test/run-page-adapters.test.ts` executes the actual page seams;
  browser wiring also covers a plugin owner's namespace, surface/label propagation and queued-press rollback. Auto cursor
  preview reads the host/Browser backend's model values.
- The page draws no Run summary chips: the Runtime header shows the checked preset instead, and `run-page-model.ts` has no
  summary composition. `run-parameter-summary.ts` and the chip observations in `run-model.ts` remain only for the
  declaration parity tests.
- `platform-adapters.ts` performs the platform selection, save, Run pin and tab-order reducers' effects through
  page IO, binding each completion to the write that started it (`test/platform-adapters.test.ts` traces them).
  `xrb-panel.json` stores explicit Run and Build choice orders in `platformTabOrders`. A surface without an order
  still reads the old shared slot order. `PATCH /api/layout/platform-slots` updates just the named surface using
  the workspace layout revision; section saves preserve both orders.

`run-resolver.ts` is the typed boundary for saved intent, availability by field and effective Run values. The page and
server supply observations and already-read settings; the resolver does not read or write stores. Run, Publish, Build and
Export take the app's saved Run settings once, when they are accepted (`src/run-settings-api.ts`), and every later step
uses that copy. `test/run-resolver.test.ts` covers the pure resolution; `test/package-run-parity.test.ts` checks Build
and Export, including a Build that waits. `test/run-preset-cutover.test.ts` checks that nothing of the earlier Run
presets is read, imported or used.

Launch-only guards stay in the page: a Headset choice that cannot run here, the app kind a section needs, and the
Debug module being installed (a fact the declaration reads). The disabled-provider Fullscreen fact remains field-only,
deliberately excluded from snapshots and preset matching. A saved display or screen that is not available stays selected
and reads `<name> (not available)` once the facts are known, never while they load; it disables Start with the reason, as
the panel refuses that Run, and nothing is chosen in its place. A saved multi-select choice that is not offered (Hands
without a hand provider that runs on the platform) is not listed once the facts are known and stays saved through edits of
the shown choices; Run admission leaves Hand out of a managed run and logs why once.
No declaration means no unchecked preset list or application. The synthetic public packager in
`test/fixtures/run-declaration-extension.ts` adds a switch and conditional dropdown without consumer edits;
`run-declaration-extension.test.ts` covers their pure contract and `run-declaration-extension-browser.test.ts`
covers real discovery, UI saving and reload.
Their table tests run in about a second with no browser, server or files (the
HTTP tab-order store cases are in `test/platform-order-store.test.ts`):

```bash
pnpm --filter @xr-build/control-panel test:run-model
```

`test/run-model-boundary.test.ts` (outside that set) checks that their import graph reads no page, storage, network,
timer, clock or filesystem. CI runs all of them in the ordinary control-panel groups.

The bounded browser command runs exactly one Desktop, Browser, Headset and public-declaration wiring test serially:

```bash
XRB_TEST_BROWSER='<installed browser executable>' pnpm --filter @xr-build/control-panel test:run-wiring
```

It requires an existing installed browser; the script runs in one managed test run (below `DELIVERY_SCRATCH`, else the
documented fallback) that is removed afterwards. Missing configuration, failed tests or any skipped test refuse acceptance
when it runs. CI does not run this launcher: its four files run as ordinary tests in the control-panel groups, so the
exact four-pass check is a developer command only.
The broader Browser/Headset assertions remain intact. This is page/server wiring, not a native/device launch test.
For adding parameters, see the [declaration-only recipe](embedded-extensions.md#adding-a-run-parameter-declaration-only).

## Layout

- `native/host` - `app-host.exe`: CEF off-screen browser -> frame on the display (side by side for a 3D display);
  eye poses, hand stream, display info and display timing go to the page over a loopback WebSocket ("host channel").
  Display, input and platform are providers: built in (`desktop`; `none`/`replay`/`simulated`) or plugin DLLs
  found in `<exe>\plugins\<name>\` and every `--plugin-dir=`. `<exe>\app.json` names the providers a
  packaged app starts with.
- `native/plugin-sdk` - the C ABI header plugins build against (ABI 1.5; the optional page-frame signal is described in [debug.md](debug.md#telling-a-tracker-when-a-page-frames-copy-is-done)).
- `packages/runtime` - `@app/runtime`, standalone neutral SDK, React and UI subpath entries. New apps vendor it as an ordinary local dependency; managed embedded snapshots receive the same checked package. No app source aliases or core path variable are needed. The host exposes `__APP_HOST__` and its deprecated bridge alias.
- `packages/sdk` - deprecated `@xr-build/sdk` core compatibility exports, JS SDK for three.js apps (`createXrb()`: stereo rig, hand input, pointer emulation;
  without a host, a WebXR headset session with the headset's hands and a virtual panel, `src/webxr.ts`).
- `packages/react` - deprecated optional `@xr-build/react` compatibility bridge for React 19 / Fiber 9. The SDK still owns renderer,
  frame clock, camera, projection, stereo, WebXR and input; no competing Canvas. See its [API/ownership guide](../packages/react/README.md).
  [Hello Cube](../embedded/projects/archive/hello-cube/README.md), UI Kit, Launcher and the new-app template have separate run/public component entries, preserving authored appearance and behavior. Launcher imports the UI Kit app's exported React controls. Existing vanilla apps and imperative UI Kit consumers remain supported. See [app composition](app-components.md) for source aliases, ownership and examples. Component source/manifest changes join existing managed build-input fingerprints. No themes or application settings are introduced.
- `packages/ui-kit` - deprecated `@xr-build/ui-kit` compatibility exports for `@app/runtime/ui` and its React controls.
- `packages/charts` - dependency-free chart primitives (graph, bars, meter) any panel module or app page can use; served at `/charts/`.
- `packages/app-icon` - app icons: default icon and colours, `.ico`, `app-icon render` (the app renders its own icon).
- `packages/control-panel` - local control panel (Node server + browser UI, 127.0.0.1:5180 for user mode,
  5181 for explicit workspaces) over the workspace:
  projects, web and package builds, runs with live status, camera view, icon studio, "Rebuild host" (host +
  selected plugins). User mode: `start.vbs` or `pnpm panel`; repository mode: `start-repo.vbs` or `pnpm panel:repo`.
- `templates/workspace`, `templates/app` - what the panel creates: a new workspace, a new app.
- `embedded/` - core-owned product workspace for approved public plugins/projects; no independent `.git`.
  Same root-relative manifests and `plugins/`, `projects/<section>/<id>/`, `docs/`, `third_party/` structure as a user
  workspace. Product sources/defaults are read-only in ordinary panel use; user config belongs in
  `<selected-workspace>/config/plugins/<id>/`. Developer public dependency fetches use core `.cache/native-deps/`; explicit
  desktop setup can provision checked user-owned core native dependencies without changing product sources.
  Embedded project IDs are origin-qualified and retain stable logical identity through organization changes. Embedded
  apps use the normal compact Develop/Publish/Build UI and support ordinary settings/name/icon edits, development,
  runs, packaging, publication, mixed sections/order and archive/unarchive; only deletion is forbidden by origin.
  Installed sources stay immutable. Explicit writable actions prepare durable editable public inputs in the selected
  project repository's `.xrb/embedded-projects/<scope>/w-<id>/workspace/`; no separate Copy step or catalog duplicate.
  Working sources/settings/deployment identity survive rebuild/restart and stay outside disposable caches. Logical
  embedded placement in `xrb-panel.json` never moves product folders. Operation locks in `.xrb/embedded-locks/`
  protect builds/settings/organization and remain leased for active runs. Explicit source-consuming actions automatically
  refresh changed installed inputs through baseline-aware atomic working generations, retaining compatible source edits,
  personal settings/identity/icons/recordings and all previous generations. Legacy state upgrades keep its complete old
  tree recoverable. Genuine conflicts/unsafe state block the action without stale-source fallback; normal Apps cards have
  no routine source-review banner/button. Generation-pinned output survives refresh, while new consumers require current output.
  Valid unmaterialized packaged preview/run stays read-only. Optional independent copies reset deployment/device identity.
  Launch config/default icons use integration-workspace `build/project-state/`; effective recordings use writable sources.
  Legacy personal `config/projects/<key>/run.json` choices remain scoped/revision-checked and import once into effective
  settings; malformed/linked/schema-mismatched records block preparation without replacement. Normal settings then
  take precedence. Managed public dependencies retain pinned/frozen isolated installation, prerequisite ordering and
  checked immutable finalized output under integration-workspace `build/projects/<key>/`, without product writes. Cached
  preview/native runs share validated output; stale/failed/foreign state blocks automatic fallback. Browser routes pin
  generations. No user/private workspace packages or ambient repository/package-manager configuration is inherited;
  build code is trusted, not sandboxed. `setup:embedded`, `build:embedded` and `test:embedded` use explicit writable
  workspaces and fresh `build/embedded/e-<core-key>/` snapshots. Local package graphs and frozen lockfile links must
  agree; prerequisite builds precede tests/project builds. Root test and public Node CI invoke this lane explicitly.
  Approved embedded modules include consolidated Publisher, the authored hand implementation/recording compatibility library with its
  plugin-owned nested package (`plugins/*/samples/*`), and the explicitly configured headset packager.
  Seven public project groups preserve core/archive sections with desktop/no-input defaults and no deployment identity. The duplicate embedded starter is retired; New project still uses the canonical core template with its 3D icon/theme and required notices. Existing user projects and retained embedded working state are never deleted by product retirement.
  Headset tools remain explicitly provisioned user state, never global discovery/downloads or bundled binaries. Explicit Build creates an absent per-app local signing identity automatically; existing/partial identities are never replaced. Signing storage is never copied into development snapshots.
  Hand source/build descriptors use public reviewed dependencies, user-owned state and synthetic default validation;
  unverified model/device payloads remain external and never start/download implicitly. Publisher local/production
  service IDs remain stable, production defaults disabled/unconfigured, and persistent local history lives outside build
  caches in user `.xrb/publication/publisher-webxr/local`. Validation snapshots are not activated runtimes or distributable packages.
  Plugins source selection is available in the UI with revision-checked, locked preference updates and paired idle
  publisher/packager refresh. Out-of-band catalog/preferences/runtime changes refresh coherently when idle; new actions
  recheck state, busy refresh blocks new consumers, and changed already-executed module/dependency code or tool identity
  requires actual restart. Declared exports/references resolve #aliases through selected origin-qualified owners.
  Desktop packages stage fixed host/CEF inventories and selected DLL/license files; additional plugin assets require
  a bounded xrb-runtime.json allowlist. Source/credential/link escapes and existing-folder/version replacement are refused.
  All panel adapters receive neutral checked input snapshots. Explicit setup:services activates isolated public dependency/
  build snapshots with locked source-bound receipts; discovery never installs private/user packages or writes product source.
  Operational content checks are not export/license approval; actual promoted-module/distribution acceptance remains open.
  Reviewed cache cleanup removes only owned obsolete working generations, preserving reserved/published/current/unknown/
  Git/private/KEEP data and all user configuration/recordings. It never auto-removes stale locks.
  See `docs/embedded-extensions.md` for implemented contracts and remaining rollout work.
- `tools/fetch-deps` - native binaries with pinned SHA-256s: the core's into the git-ignored `.cache/native-deps/`
  (`coreNativeDepsDir`, downloads in `.downloads/`), the workspace plugins' (`--workspace`) into
  `<workspace>/third_party/`. An older checkout's fetched `third_party/` entries are moved there first, never deleted.
  A CMake build folder configured by hand keeps the old cached `XRB_THIRD_PARTY`: delete its `CMakeCache.txt` or
  pass `-DXRB_THIRD_PARTY=` once.
- `tools/name-guard` - the name guard (hashes in `banned.sha256`).
- `tools/vendored` - `pnpm vendored`: committed upstream material in `third_party/<id>/`. `verify` checks every
  package against its `vendored.json` offline, `verify --upstream` byte-compares it with the pinned public archive
  (CI: packages a PR changes; pushes to `main` and nightly: all), `add`/`update`/`remove` are the only writers.
  Builds copy vendored files only with `stageVendored()` (`tools/vendored/stage.mjs`).
- `tools/worktree` - `pnpm worktree add|enter`: a task checkout in `.worktrees/` shares only the fetched core
  dependencies; its builds stay local to it. A private workspace is cloned into it independently, never linked.
  `pnpm task:repos` provisions such an independent private clone when a task needs one.
- `tools/pr-automation` - CI policy tests; the nightly triage is MyWorkflows' reusable workflow, called from `.github/workflows/nightly-triage.yml`. The CI plan, the `CI required` aggregate and the failed-tests and footprint recording come from MyWorkflows (`actions/ci-plan`, `actions/ci-required`, `actions/ci-record`, `actions/ci-footprints`), configured by `.delivery/ci.json`.
- `.github/` - CI (`ci.yml`: ready PRs keep fast selected checks; full Windows host build/tests run nightly on
  `main` or by explicit CI dispatch, not on PRs or `main` pushes), nightly triage, and
  `delivery.yml`, which only forwards pull-request events and the bot credentials to the shared delivery workflow.
  To run the native checks by hand, or to repeat an edited or flaky test back to back in one job, dispatch `ci-lanes.yml` (inputs `lane`: `native` or `files`, `files`: space-separated test paths, `rounds`: 1 to 10). The files lane sets `XRB_CORE` and `XRB_PLUGIN_API` to the checkout and runs each round through `pnpm test:files`, which runs each file the way its own job does (tsx files with their package's tsx, the rest through `pnpm test:focus`, embedded project tests refused), so embedded plugin owner tests run there too; naming a hand-tracking sample test file also installs that sample's own dependencies from the embedded workspace. It publishes no `CI required` check; the pull request's own CI stays the merge gate.
  A ready pull request that adds an unarchived OpenSpec change plans no test job until the delivery bot archives it. A qualifying green run of the same tree lets a merge push skip all jobs. A checks-only push runs Name guard (see [CI build gates](ci-build-gates.md)).
  The hosted control-panel groups set `XRB_TEST_BROWSER` to the Windows runner's preinstalled Chrome. The planner gives each group the test files the change reaches and, on fix pushes, its previous run's failed files. Two guard files run in the public build job, and the Host build and tests job names some control-panel files of its own.
  Their test scratch, Chrome profiles included, is below `runner.temp` on the runner's temp drive, as is that of the
  Embedded public boundaries job's native compiler and embedded workflow fixtures: the OS drive's slow writes, worst
  while the runner image installs updates early in each job, stalled Chrome past test limits.
  Test Chrome starts with `TcpPortRandomizationWin` turned off: on these runners about one in 16,384 of the random
  local ports Chrome asks Windows for fails its connect with `net::ERR_NO_BUFFER_SPACE` (System log: Tcpip 4231),
  which left a panel page without one of its modules. Windows' own port choice does not fail this way.
  Test Chrome also fails every request to a host other than `localhost` and `127.0.0.1` at once: a panel page's web
  font request that hung held the page's load event, so its content never showed. The fixture answers the panel pages'
  web font requests itself from the vendored packages `panel-font-sans` and `panel-font-mono`, so layout checks and
  screenshots use the panel's real fonts. A test that pauses a request with DevTools interception still gets it first.
  A control-panel group fails before running tests if Chrome is missing. Every planned group stays required by `CI required`. Group durations come from the duration map in `.delivery/ci.json`; until a measured map is committed, the planner balances groups by file count.
  On a browser-fixture failure, the group's `control-panel-<group>-browser-failures` artifact contains a state report
  and, when Chrome responds, a viewport screenshot. The public-build job puts the same reports in its gate artifact,
  and the Embedded public boundaries job in its `embedded-browser-failures` artifact.
  For an isolated fixture run, set `XRB_TEST_BROWSER_FAILURE_DIR` to an output directory outside test scratch.
  The fixture captures navigation readiness, selected controls and current transitions before teardown. Its trace
  records Chrome's first test target and document response, matching loopback HTTP request and finish times, Chrome's
  own Network events for each request of the navigation (requested, sent, response, finished, or failed with Chrome's
  error), Chrome's console and network log entries, and a bounded Chrome stderr tail. Times are relative to browser
  launch. Request records omit queries, headers and bodies. The trace reads Chrome's events on a second DevTools
  connection to the page: a panel page sends about 1 MB of Network events, and on the test's own connection a
  readiness check's reply waited behind them past its 10 s limit.
  The trace's `commands` name the last DevTools command Chrome answered, each command that ran out of time (when it
  was sent, what it asked the page to run without addresses, and `lateReplyMs` when Chrome's reply came after its time
  ran out) and the commands still unanswered. Its `testEventLoop` lists each time the test process's own event loop
  ran at least 250 ms late, with when the stall ended (`endedMs`) and how long it lasted (`lateMs`). A `Timed out:`
  failure then reads three ways. A stall across the command, with `lateReplyMs` a few milliseconds after `timedOutMs`:
  the test process stalled, and Chrome had answered in time. No stall, and the page state and screenshot taken after
  it have no capture error: the page answered other commands, and the command itself did not finish, such as a page
  promise it awaited. No stall, and the page state and screenshot also timed out: the page stopped answering.
  The fixture does not retry the test or extend its deadlines.
  A page that is not ready in time fails with `Page not ready` and its address, then names what it still waited for:
  the previous document, the body's `workspace-pending` class or `data-page-shell-pending`, each `[data-page-pending]`
  element, or, once those are done, the test's own ready condition.
  A test that needs Chrome's out-of-sight page load (`withBrowser(..., { tab: true })`) reaches the page through its tab,
  because Chrome does not prerender a page DevTools attaches to directly, and its commands follow the page the tab shows.
  When the prerendered page replaces the shown one, Chrome detaches the leaving page first: it refuses a command that
  reaches that page afterwards and never answers one the page had not answered yet. The fixture sends such a command
  to the page that replaced it within the command's own time limit, so a command sent during the switch may also have
  run in the leaving page.
  Chrome's startup counts inside the test's own time limit, so a browser test's limit is the fixture's startup
  allowance, `BROWSER_STARTUP_MS` (60 s), for each Chrome it starts, plus the time its own steps need, as in
  `timeout: BROWSER_STARTUP_MS + 30000`. On loaded hosted runners Chrome has taken over 30 s to load its launch page.
  A test's time limit ends when its browser is ended. The ending asks Chrome to close, also after a failed test, and
  gives it 10 s to exit by itself: Chrome ended from outside while it starts an unsandboxed helper leaves that helper
  suspended for good, outside Chrome's job and naming the profile, because Chromium adds a helper to its job only
  after creating it. A browser that does not exit in time, or exits with a failure, is ended with its process tree,
  and on Windows so is every process whose `--user-data-dir` is its profile. At each limit Windows is asked whether the
  browser still runs, because a test process kept busy past a limit runs the limit before the exit it missed; a browser
  still running 30 s after its tree was ended fails its file's cleanup with taskkill's answer and what Windows holds of
  the process: its threads' states, CPU time and handles. A browser whose test never reached its
  own ending, as one stopped at its time limit, is ended that way when its file ends. Chrome's helper processes keep
  the profile open after the browser exits, on a loaded runner for over a minute, so each test file waits for them and
  removes the profiles after its last test.
- `.xrbuild` - ignored independent private clone: projects, plugins and pinned Git LFS dependencies, with its own
  `.git` and LFS hooks; credentials, installed packages and generated builds stay ignored in that repository.
- `tools/add-to-start.vbs` - adds the ordinary "XR Build" user-workspace shortcut; `--repo` and `--user` can
  explicitly retarget that shortcut. `tools/add-dev-to-start.vbs` adds a separate "XR Build Dev" shortcut that
  invokes the stable checkout's `start-repo.vbs`. Install Start-menu shortcuts from a stable checkout, not a
  disposable task worktree; use the task worktree's repository launcher directly for task-specific development.

## App settings

In `app.json`, declare the controls the panel should show in the **App** card below **Runtime** on Run, Publish and Build. For example:

```json
"appSettings": [
  { "id": "palette", "label": "Palette", "type": "enum", "default": "warm",
    "choices": [{ "id": "warm", "label": "Warm" }, { "id": "cool", "label": "Cool" }] },
  { "id": "music", "label": "Music", "type": "toggle", "default": true },
  { "id": "volume", "label": "Volume", "type": "number", "min": 0, "max": 1, "step": 0.1, "default": 0.5 },
  { "id": "masterVolume", "label": "Master volume", "type": "number", "min": 0, "max": 100, "step": 1,
    "default": 60, "control": "slider", "unit": "%" },
  { "id": "learnMore", "label": "Learn more URL", "type": "text", "format": "url", "maxLength": 256,
    "default": "https://example.test/learn" }
]
```

Keep IDs stable and unique within the list (or within an enum's choices): start with an ASCII letter, then use
letters, digits, `_` or `-`, up to 32 characters. Use at most 16 settings and 16 choices per enum, with plain
labels of up to 80 characters. Numbers require finite `min`, `max` and positive `step`; values are aligned to steps from `min`.
Number fields use steppers. When `control: "slider"` is set and there are at least two valid values within the
bounds, a synchronized slider appears beside the stepper. The stepper shows the number; an optional plain-text `unit` of up to 16 UTF-16 code units is shown alone after the slider and appended to its accessible value, without scaling the number. For example,
`"unit": "%"` shows `%` after the slider and reads `60%` for the number `60`; use `"unit": " dB"` to include a space. Sliders support keyboard
arrows, update the stepper as they move, save committed edits while idle, and send temporary updates while running.
Text is a single line and commits on blur or Enter. It preserves whitespace and punctuation; plain text can be empty.
`maxLength` is optional (1–512 UTF-16 code units, default 512). With `format: "url"`, the value must be an absolute
HTTP or HTTPS URL with a host and no raw whitespace; the panel does not visit the URL. The complete effective
settings map must fit in 1,280 serialized JSON code units, including keys and defaults, for launch and live transport.
Without a declaration, the Application card still shows applicable library and controller controls and the app's AI tab.

Application shows the app's settings under **General**. To give some of them a section (a tab when the card is
folded) of their own, list them in the top-level `appSettingSections`:

```json
"appSettingSections": [{ "label": "Sound", "settings": ["music", "volume", "masterVolume"] }]
```

Sections follow General in their listed order, then each library's parameters and Controllers. Use at most 8, each with
a plain label of up to 32 characters other than General and unique regardless of case, naming one or more declared
settings; a setting belongs to one section at most. The panel alone reads `appSettingSections`; do not pass it to the
runtime.

To group settings into small tabs inside the **App** tab instead, as **Display → Controller** shows its **Left** and
**Right**, add `"subtab": true` to those sections:

```json
"appSettingSections": [{ "label": "Audio", "settings": ["music", "volume", "masterVolume"], "subtab": true }]
```

With at least one such section, the **App** tab shows small tabs at its top: **General** first, with the settings no
section names (left out when there are none), then each `subtab` section in its listed order. Sections without it stay
tabs of their own after **App**. A section takes only `label`, `settings` and `subtab`, and `subtab` must be `true`
when present. A small tab shows a warning dot while one of its settings has an error, and so does the **App** tab.
The small tab last picked is remembered in this browser. Every small tab's settings save, change live and return at
**Stop** as the shown ones do. An app without `subtab` looks as before.
The panel stores idle choices separately in `appSettingValues`;
if you remove or retype a setting, update any incompatible saved choice in the same manifest edit.

Pass the same declaration to the runtime (for example, bundle just the manifest's `appSettings` field):

```ts
const runtime = createRuntime(renderer, { appSettings: declaration });
const applyVolume = (value: unknown) => { if (typeof value === 'number') music.setVolume(value); };
applyVolume(runtime.appSettings.get('volume'));
const unsubscribe = runtime.appSettings.onChange('volume', applyVolume);
```

Read the current value at startup; subscriptions report changes only. Unsubscribe when the consumer unmounts;
`runtime.dispose()` releases all subscriptions. Standalone runs use the declared defaults when no settings are
stamped. Edits during a managed run do not save: Stop restores the saved values.

Embedded packages freeze the saved values at Build. Publish freezes them in the release page. For Headset and any
package that opens a published page, re-publish after saving changes; rebuilding the launcher alone does not apply
those changes. Do not put secrets in these settings: the values are readable by the app page.

## App assets

Apps keep models, textures, HDRIs, sounds and fonts in their root `assets/` folder and load them with
`assetUrl(path)` from `@app/runtime`. `appAssets()` (`packages/runtime/src/vite/app-assets.mjs`, exported as
`@app/runtime/vite`) serves the folder in the dev server and emits it as `dist/assets/`; the panel's build step copies
what an older Vite config left out (`packages/control-panel/src/app-assets.ts`). See the runtime README's App assets.

## Build and run (Windows, VS 2022 Build Tools)

```
pnpm fetch-deps                                   # once; the core's .cache/native-deps/
pnpm fetch-deps:repo                              # refresh .xrbuild assets from external sources when available;
                                              # a Git LFS clone already has the pinned binaries
pnpm fetch-deps --workspace                       # user workspace plugins (XRB_HOME or home default)
cmake -S native/host -B native/host/build -G "Visual Studio 17 2022" -A x64
cmake --build native/host/build --config Release
native/host/build/Release/host-tests.exe          # unit tests; add --offline-only on a machine with no GPU (without it, an unproven live recording ends 3)
start.vbs                                         # user workspace control panel
start-repo.vbs                                    # this checkout's .xrbuild workspace
```

### Start a dev environment

A dev environment is this checkout's core serving the control panel on an isolated copy of an existing workspace,
with that workspace's projects, plugins, settings and prepared runtimes. Use it for development, and whenever an agent
is asked to start or open a dev environment. Run it from the main checkout; start one from a linked worktree only to
run that worktree's own core, since every checkout gets its own copy:

```bash
pnpm install --frozen-lockfile    # once per checkout; the launcher imports this repository's packages
pnpm panel:dev --open
```

1. **Source.** The launcher reads `--from=<workspace>`, else `XRB_DEV_SOURCE`, else the main checkout's private
   `.xrbuild/` (also from a linked worktree), else this checkout's own `.xrbuild/`. With none it refuses and copies
   nothing. The source is only read, never written.
2. **Workspace.** `pnpm panel:dev --help` prints this checkout's group path, `~/.xrbuild-dev/<checkout-folder>-<hash>`.
   Its `.current.json` sibling selects the actual copy; new copies use `<group>.g-<id>/workspace`. The first launch
   copies the source and runtimes prepared under `~/.xrbuild`, then builds what is missing, such as the host and native
   plugins. Meanwhile the address shows a **Preparing workspace** page naming the current step. A first launch copies
   gigabytes and, with a native build, takes about ten minutes. An ordinary launch reuses the selected copy with its
   settings and edits, bringing in only newly prepared runtimes and changed plugin code. A legacy plain copy is reused
   at its original path. `--refresh` prepares a new generation and switches the receipt only after preparation succeeds.
3. **Port.** The panel answers on `http://127.0.0.1:5192`; `XRB_PANEL_PORT` chooses another. An occupied port is
   refused and nothing is stopped: if that port already serves this checkout's copy (see the check below), use it;
   otherwise choose another port.
4. **Lifetime.** The command keeps running in its terminal. Quit with **Quit** in the panel or Ctrl+C in that
   terminal. Edits stay in the copy and are never written back to the source.

Check that the dev environment serves the expected projects; with another `XRB_PANEL_PORT`, use that port. First,
which workspace the panel serves:

```bash
curl -s http://127.0.0.1:5192/api/ping
```

`workspace` must be the `workspace` folder of the current member named in the group's `.current.json` receipt, and
`repo` this checkout. An adopted legacy member uses the plain group path. Then list the projects
in the source from step 1, such as the main checkout's `.xrbuild`, and the projects the panel serves from the copy:

```bash
find "<source>/projects" -maxdepth 3 -name app.json -o -name xrb-project.json
node -e "fetch('http://127.0.0.1:5192/api/projects').then(r=>r.json()).then(j=>{for(const p of [...j.projects,...j.archived])if(p.origin==='workspace')console.log(p.dir)})"
```

Every folder with a manifest in the first list must appear in the second, archived ones as `projects/archive/<name>`.
A folder without `app.json` or `xrb-project.json` is not a project in either list. The panel also lists bundled apps
from `embedded/`, such as Launcher and UI Kit, with `origin` `bundled`. In the browser, **Active** and **Archive**
show the same projects. A panel that shows only the bundled apps is not serving the copy.

**Why not start the server directly.** `node packages/control-panel/src/server.ts`, which `pnpm panel` runs, serves
the workspace it is given: `--workspace=`, else `XRB_HOME`, else `~/.xrbuild`. It creates, copies and prepares
nothing. Given an empty or scratch folder, it lists only the bundled apps; given the live `.xrbuild/`, it changes that
workspace itself. Only the launcher selects the source, creates or reuses the copy, copies prepared runtimes, gives the
panel its own home and settings, builds the missing runtime before the panel opens and runs the panel in development
mode. `pnpm panel:repo` and `start-repo.vbs` hand over to the launcher only in a checkout without its own `.xrbuild/`
clone, such as a linked worktree; in the main checkout they open the live `.xrbuild/` itself, on port 5181.

The next section describes each of these steps in detail.

### Development panel with an existing workspace

Fresh linked worktrees automatically use the existing isolated development launcher when started with
`pnpm panel:repo`, `start-repo.vbs`, or the direct server's `--workspace=.xrbuild` (including its absolute task-local
path). The main checkout's private workspace is selected **read-only** as the snapshot source, never as the running
panel's writable workspace. There is no separate copy/install step and no private source enters core Git.

The direct development command also discovers that source automatically:

```bash
XRB_PANEL_PORT=5192 node tools/dev-panel/dev-panel.mjs --open
```

For an independent fresh checkout, explicitly configure `XRB_DEV_SOURCE=<existing-workspace>` for the launch or pass
`--from=<existing-workspace>` to this command. Precedence is `--from`, then `XRB_DEV_SOURCE`, then the linked main
checkout's private workspace, then this checkout's own private workspace. Missing configuration refuses with guidance
rather than silently opening a core-only environment. Never point the running panel directly at your live workspace
or junction it into a task. A checkout with its own independent private clone and arbitrary explicit workspaces keep
their normal direct launch behavior; ordinary user mode is unchanged.

While the snapshot is being prepared, the panel address already answers with a **Preparing workspace** page that names the
current step, using the same build-style title suffix: **Preparing workspace (X/5)**. Its real phases are Checking
workspace, Copying workspace, Copying prepared runtimes, Preparing application runtime, and Starting panel. The line
below names the phase (or the existing Rebuild recipe's current named step), not a file-count estimate. File counts
remain available in diagnostics. It moves into the panel only after every phase succeeds, or shows why preparation failed.
`--open` still opens the browser once the panel is ready.

When the host must be compiled and neither the snapshot nor the checkout's `.cache/native-deps/` has the pinned core native
libraries (a fresh worktree has not run `pnpm fetch-deps`), Preparing application runtime first downloads them into the
snapshot's own user-owned generation, exactly like Desktop setup; the checkout is not written. A failure names the
actual error (for example the compiler's or CMake's message, not only "Command exited with 1") in the shared progress
dialog's failed state, with the latest preparation output and **Copy log**, which copies the reason and that output together.

Run from the development checkout (equivalently `pnpm panel:dev --open`). An optional `--from` overrides the
read-only source selection. The server/core always come from this checkout. Port 5192 is the fresh-copy/snapshot default;
choose another free `XRB_PANEL_PORT` to keep existing panels running. An occupied port is refused: this command
never stops or switches another panel. Device/host capture still has the normal single-owner limits.

The first launch copies plugins (including `bin/`), dependencies, project sources/built `dist/`, settings and
configuration into the snapshot's `workspace` folder. The snapshot lives outside Git, beside its stable
`~/.xrbuild-dev/<checkout-folder>-<hash>` group path (`--help` prints that path), because
plugins may refuse runtime files inside a checkout: MANO keeps its licensed models out of Git and will not run
from a snapshot inside one. **Prepared runtimes behave as in a regular launch:** every generation under
`~/.xrbuild/plugins/<runtime>/<generation>` (hand-processing runtimes, tracker payloads and any other prepared
prerequisite) is mirrored into the snapshot home, without download/build caches, and only its receipt's source is
rebound to the copied plugin. Nothing is verified or repaired while copying: Run and Build verify a copy exactly as
they verify the original, so a stale or incomplete generation fails the same way in both. A separate local
home under the snapshot's `home` folder isolates runtime/setup state and logs, including plugin code that uses
`os.homedir()`. The panel and every program it starts get that home as `HOME`, `USERPROFILE` and `LOCALAPPDATA`, so
Windows' Local AppData known folder points into the snapshot too. The one exception is Debug Tests' Installed Windows
package check: it starts the package with the profile the launcher had (kept in `XRB_DEV_PROFILE`), so the package uses
the data folders of a normal launch. Use `--source-user-root=<path>` only when the installed runtime home differs from
`~/.xrbuild`.
Missing, stale or invalid runtimes are reported by their consumer rather than installed/downloaded or silently
accepted. Every launch, also an ordinary relaunch, copies generations prepared or re-prepared in `~/.xrbuild` since
the last one; unchanged generations are not copied again.
Before opening the panel, an isolated worker runs the same ordered preparation recipe as Rebuild, readiness-driven
rather than forced: copied workspace dependencies, declared application components, then the current core's host and
selected native plugins when missing/outdated. Compatible workspace binaries are reused. The serving child starts
fresh only after preparation succeeds, so no additional Rebuild is needed just to finish a fresh snapshot. Missing
system/optional SDK prerequisites remain explicit failures or normal optional warnings; startup never starts devices,
installs system tools without consent, or writes to the source. Rebuilds also stay in the copied workspace.

**Settings are isolated copies**, including `xrb-plugins.json`, panel/Hands configuration and project settings.
Embedded apps keep their personal choices in durable `.xrb/embedded-projects` working generations, not just
`config/`. A first copy or explicit refresh carries the source checkout's validated current working projects,
rebinding their ownership, paths and output namespace to this checkout and snapshot. Other checkouts' records,
old generations, leases, package-manager stores and installed working dependencies are not copied. The existing
baseline-aware source refresh still preserves personal choices when product sources change. A snapshot made
before this copying was supported warns to use `--refresh`; ordinary reuse never replaces development edits.
App Settings follow project input/platform choices, not the enabled-plugin inventory: selecting Hand shows
Hands and its workspace presets on host platforms; packaged Headset uses its own tracking instead. Global
plugin settings and Hands mesh controls remain on their normal pages.
Development changes survive relaunch; there is no automatic write-back. Ordinary relaunch does **not recopy**
settings, projects or dependencies (prepared runtimes follow `~/.xrbuild` as described above). **Plugin code always
follows the source:** every launch checks source plugin file stamps (sources and native binaries), and when they
changed it replaces the snapshot's `plugins/` folder with the current source plugins, prepared as a first copy prepares
them. Native build state recorded for the replaced code is dropped, so a plugin without a usable source build shows
as not built. Development settings, projects and `xrb-plugins.json` stay as they are. A change to the source's plugin
preferences (`xrb-plugins.json`) only prints a warning naming `--refresh`. Edits made while the panel is already
running are picked up at the next launch, not synchronized live.

To adopt current source settings/projects as well, quit this development panel, then add one flag:

```bash
XRB_PANEL_PORT=5192 node tools/dev-panel/dev-panel.mjs --from=D:/Projects/xrbuild/.xrbuild --refresh --open
```

`--refresh` deliberately replaces development settings with the source copy. It prepares the new generation at its
permanent path and atomically switches the group's `.current.json` only after copying and required runtime preparation
succeed. Neither snapshot tree is renamed. The previous copy stays at its reported path as the one recovery backup
**until the next successful start**: expiry runs after a later launch's own panel answers, not during a failed launch
or an in-panel Restart. Repeated refreshes designate only the last current copy as the backup; older copies are
removed after readiness. A locked leftover is reported and retried on a later launch or by `pnpm panel:dev:clean`,
without blocking the new panel. Legacy `.backup-*` siblings are still recognized. Development keys are committed and
verified in the private store before retiring or deleting a copy; refresh does not need to rewrite a receipt in the
old tree. `--workspace=<snapshot-storage>` selects a different group path, **not** a live workspace or a physical
generation. Storage inside Git is accepted with a warning, since plugins that require storage outside Git will not
run there. Reuse refuses another source or owning checkout.

Preparation and running panels hold the group's sibling `.lock` lease (shared by both layouts), which records the
wrapper, its phase and its panel child. The repository shortcut matches the selected generation for the exact checkout
before reopening an existing panel, rather than expecting the legacy workspace path.
Launch, refresh and cleanup all take this same lease; a live or uncertain owner (including a crash between starting
a panel and recording it, and older leases that do not record their child) is never removed automatically. A lease
whose recorded wrapper and child are both positively gone is replaced by the next launch.

#### Automatic cleanup and wipe

After this launch's own panel is ready, the wrapper runs one background pass (it never delays the panel and its
failures never stop it): it expires the backup described above, then removes managed sandboxes under
`~/.xrbuild-dev` whose **recorded owning checkout no longer exists** (with their backups and stale lease), one group
at a time under that group's lease, after preserving their development identities. Orphan collection never touches
the running checkout's group. A sandbox without a recorded owner (made before owners were recorded) is kept and named once in the
log; age, folder name, source or branch never make a sandbox removable. Custom `--workspace` destinations are never
swept; only their own backup expires. Removal never follows links, handles paths longer than 260 characters on
Windows and reports exactly what it removed. Anything kept or failed is listed by `pnpm cleanup:pending` and retried
at the next start; a sandbox whose old keys cannot be proven to be development keys is kept with that reason.

To remove sandboxes on demand, quit their panels and run:

```bash
pnpm panel:dev:clean
```

It lists recognized generations and legacy sandboxes/backups with their sizes, then removes their isolated projects,
settings and files. By default it removes no sandboxes if any group is in use or uncertain; `--skip-locked` leaves
those groups whole and removes the rest. `--root=<managed-sandbox-root>` must name a folder `.xrbuild-dev`.
Generation owner records allow cleanup to retry an interrupted copy or a partially removed generation. Legacy
`snapshot.json` receipts, recorded legacy backups, and this tool's own stale leases are still recognized. For a group
with a current generation, a legacy-looking sibling needs its own ownership receipt. Refresh carries forward the exact
backup paired by the old primary's receipt. Unverified lookalike folders are listed and left untouched. If a folder still refuses removal, the command names the failure
and reports only bytes it actually removed.

The same command also removes idle test runs: marked `r-<6>` folders of the current user whose recorded process is
gone, below `DELIVERY_SCRATCH`, the documented fallback (`%ProgramData%/XRBuild/s`) and `--scratch-root=<parent>`.
A run in use, the current run, unmarked or malformed folders, another user's runs, links and the workflow's own task
folders and markers are listed and left untouched; old short-path folders made by hand are never adopted.

Once, it also removes test folders that older repository tests left in your system temp folder: only names made of a
reviewed literal prefix from this repository's tests (for example `panel-host-`) plus exactly six generated characters,
whose content looks like a test fixture. Folders with a link, a KEEP marker, key-like files, a Git repository (other
than the old `finalize-` fixture), or recent writes are listed and left; nothing is checked while a repository test
runs. A completed pass is recorded in `<home>/.xrb/state/test-temp-migration-v1.json` and is not repeated; a receipt
that earlier versions wrote to `<home>/.xrb/maintenance/` still counts.

Tests allocate temporary folders only with `temporaryDirectory`/`temporaryDirectorySync` from
`@xr-build/test-runner/temp` (embedded tests: `@xr-build/plugin-api/testing-temp`), with `onTeardown` for servers and
processes that must stop first. `pnpm check:temp` (also run by the module-boundary tests) refuses any other direct
`mkdtemp`/`tmpdir` use, aliases included, apart from individually reviewed production entries. Development signing identities in `<home>/keys/dev` are **kept** by default (their size is listed
separately). `--include-identity` also removes that development store, only when no development panel uses it:
apps on a headset signed with it must then be uninstalled before a build with a new identity installs. Nothing is
uninstalled automatically, and a later Build creates a new development identity only when you ask for one.

### Development identity store

Development signing keys live in `<original XR Build home>/keys/dev/v1` (normally `~/.xrbuild/keys/dev/v1`; a
configured `XRB_HOME` selects its own store). The launcher captures that home before it redirects HOME/XRB_HOME into
the sandbox; `--workspace`, `--from` and `--source-user-root` never select it. Real signing stays in its real
workspace (`config/plugins/platform-headset/signing/<package ID>`) and is never read, moved or copied; other `keys/`
siblings are untouched. Before any secret write the store is checked: plain parents, current-user-only permissions,
and, only when the home is inside a Git working tree, no tracked path below `keys/dev` plus an anchored rule in that
repository's local `info/exclude` (never a tracked `.gitignore`, staging or commit). Snapshots, rebasing, runtime
mirroring and delivery skip the whole `keys/dev` subtree, including hardlink and symlink aliases.

The core issues the store to plugin services only in a development launch whose sandbox receipt binds it; an
environment path alone grants nothing. Headset signing then uses one opaque entry per app (`entries/<ref>`), created
only by an explicit Build; toolchain configuration and build output stay in the sandbox. If the store is unavailable,
signing refuses instead of writing keys into the disposable sandbox. Refresh and recreation of the same sandbox
lineage reuse its entries; a new sandbox uses the app's stable default.

Before refresh retires a sandbox, its isolation-era development identities are copied once into the store through
checked handles, read back and committed (identical copies are reused, different ones kept as separate entries; a
partial pair is preserved but not activated). A sandbox that predates signing-file isolation and holds signing files
is refused with a security error: their development origin cannot be proven, so they are neither imported nor
deleted. The explicit identity reset removes only `keys/dev` after warning: *Development signing identity will be
removed. Apps on a headset signed with it must be uninstalled before a new build with a new identity installs.* It
refuses while a development panel or signing operation uses the store, and identities in sandboxes made before the
reset are never brought back. Reset rechecks purpose, private ownership and Git tracking before deletion. Its reset
epoch is committed outside the versioned deletion tree first, so even an interrupted repeated reset cannot resurrect
old identities; retry the explicit reset to recover that interrupted state. Migration refuses linked intervening
parents, and deduplication rechecks the private destination's actual bytes before declaring a sandbox disposable.

Cleanup results are recorded in `<home>/.xrb/maintenance/cleanup-pending-v1.json`: every inspected candidate is
removed, kept with a named reason or failed with a named error, and kept or failed items are retried. `pnpm
cleanup:pending` lists them (`--json`, `--item=<id>`, `--retry`); unknown sizes print as unknown. A warning appears at
1 GiB of actionable pending bytes or 24 hours, with required-current storage counted apart. After 3 attempts or 7 days
an item gets fresh proof or one escalation naming a single next-action command; live, unique, KEEP or unmerged data is
never deleted because of its age. The ledger folder is private to the current user. On Windows a new one gets a
protected access list naming only that user, and its owner is rewritten only when it is not already that user:
rewriting needs the take-ownership right, which a standard user lacks below the root of a second NTFS drive, where
users may only modify.

Only the ledger creates its folder, private to the current user. Earlier versions of `pnpm panel:dev:clean` could
create it first, open to every signed-in user when the home is below a second NTFS drive's root. At the next ledger
write or `--retry`, a ledger folder that is open to others is renamed unread to
`.xrb/maintenance.not-private-<time>-<id>` and a new private folder takes its place. Items the old ledger listed are
not retried; review that folder and delete it. A folder whose check cannot run, or a link, is still refused.

#### Bounded workspace output

The panel keeps only a fixed number of generations of the output it owns in the selected workspace. Only proven,
regenerable output it owns is ever removed. `build/` as a whole, `build/project-state` (recordings), `builds/`
(published packages and ZIPs), keys, `.xrb/publication`, `.xrb/maintenance` and `third_party` are not retention roots.

| Owned output | Kept |
| --- | --- |
| Embedded and project working generations (`w-*`) | The current one, plus at most 1 latest failed diagnostic; after a failure, also the last successful one |
| Immutable project output (`r-*`) and service runtimes | The current one plus 1 verified prior |
| Package stores | The store of the current lock file and the store of every retained generation's lock |
| `.xrb/embedded-projects` source generations | The current one plus 1 rollback proven redundant; unique, legacy or unreferenced source stays |
| Publication, source and package job stages (`build/publication-inputs/p-*`, `build/source-inputs/s-*`, `build/package-inputs/p-*`) | None after the job; a `KEEP` file in the stage or `XRB_KEEP_STAGING=1` keeps it for debugging |
| Local publication releases (`.xrb/publication/<provider>`) | The newest 3 per publication, plus the live release, the requested release and any release being read |
| Managed archive downloads (`<workspace>/build/dependency-downloads/sha256/<hash>.archive`) | One verified blob for each hash any declared plugin lock pins, optional sources included, plus blobs in use |

When retention runs:
- Generations: after a producer commits its receipt (1 s later), when the last reader lease is released, and once
  5 s after panel readiness while idle. That startup pass removes at most 32 entries.
- Releases: inside the local publisher's own lock, after a publish, activate or unpublish commits, plus once after start
  and when the last reader of a deferred release ends.
- Downloads: after a successful plugin dependency sync.

A retention failure never fails the build, publish or sync it follows.

Readers take leases before anything is pruned:
- Preview, run, package and export resolve output under a 30-minute lease, renewed on each request.
- Service runtimes, host paths and native dependencies are leased for the life of the panel.

Leases are files under `<root>/.ds-leases/`.
- A lease whose process is uncertain keeps its generation.
- Older panels without lease support: the first lease-aware panel writes `.ds-leases/protocol.json`, and older output
  and service runtimes are kept as `old-client-fence` until the machine has rebooted after that time.

Removal moves the exact generation into a quarantine under its producer lock. It is rechecked there and deleted, and
`<root>/.xrb-retention-journal.json` lets an interrupted removal finish later. On Windows, producers briefly recheck a
lock that denies reads during release. They still require exclusive creation before proceeding and refuse an unknown owner.

Every kept or failed entry goes to the cleanup ledger, under these owner kinds:
- `workspace-output`: generations
- `publication-staging`: job stages
- `local-release`: releases

`pnpm cleanup:pending --retry` re-checks them. A local release retry only confirms absence: release bytes are removed
by the local publisher alone.

Some things stay on purpose:
- Host `r-*` and native `n-*` generations have no receipt of their own, so only their current one is identified. Older
  ones are kept as `no-per-generation-receipt` until their producers write one.
- Unmarked legacy stages are reported, never removed.
- An unknown, tampered or changed entry is kept with a named reason (for example `unknown-receipt`,
  `output-changed-since-receipt`, `digest-mismatch`, `extracted-tree-modified`), never counted as reclaimed.

`.fetched-sha256` alone does not prove an extracted tree is unmodified:
- An extraction now writes `.fetched-inventory.json`, with a hash per entry.
- A legacy tree with only the marker is adopted only when it matches a scratch extraction of the cached, verified
  pinned archive. Without that archive it stays as `marker-only-without-pinned-archive`; nothing is downloaded.
- A destination tracked by Git, or in a checkout Git cannot read, is never replaced.
- The core's `.cache/native-deps` downloads keep their own owner.

On Windows, the launcher starts the panel front and its serving workers hidden without creating a new visible
console. Output still goes to the originating terminal or redirected log. Preparation/native workers use the same
hidden, cancellable process runner. A normal in-panel Restart replaces the serving worker while the front and wrapper
keep the snapshot lease. If the front's loaded files change, the front exits with code 75 and the wrapper starts a fresh
front under the same lease. Changes to the wrapper itself require Quit and a fresh launch.

The panel's **Update** action is disabled in this mode. Update the source yourself through its ordinary workflow,
then explicitly refresh this snapshot. **Restart** keeps the snapshot lease and replaces the serving worker.
Use **Quit** in this panel (or Ctrl+C in its terminal, which requests clean quit); never stop a different panel.
An explicit Restart follows a responsive snapshot preparer's real named step (shown on the status-bar
label's hover) even if initial provisioning takes longer than 30 seconds. Only an explicit preparation failure or a
missing replacement/preparer for the unavailable allowance shows the Restart failed notice (Restart and Close), with its
recovery sentence fully wrapped. Once the new panel instance answers `/api/ping` with `ready: true`, the page swaps to it.

### Quiet restart

No restart opens a dialog. Every path (**More → Restart**, the Restart needed prompt's Restart, Rebuild's restart when
idle, Update activation, a followed preparation, and the reloaded page's handoff) shows one status-bar label beside More:
**Restarting** for a restart, **Reloading** for a development page reload (`ui/features/shell/panel-away.js`). During warm preparation the old
panel is still usable: only Update, Rebuild and changes to runtime files wait. At transfer, the page stays visible and
readable while sending controls pause. A responsive old worker preparing a replacement does not count toward the
30 s missing-panel allowance. Failure shows the Restart failed notice with Restart and Close.

`/api/ping` carries `ready` (true once plugin discovery has settled; a warm worker reuses its prepared discovery, while a ping starts the first check if needed) and `uiRevision`
(a hash of the served `ui/` files and the SDK, chart, viewer, React and loaded panel-extension browser files served from
outside it, `src/ui-revision.ts`). Update also follows `finishingUpdatePlugins`: a replacement may answer while its
workspace plugin continuation and the discovery of its new outputs are still running.
`waitForRestart` waits for `ready` for a 10 s grace after the replacement answers, then swaps anyway: a panel that
answered has returned, so only a missing replacement fails a restart. When the `uiRevision` the page
loaded with equals the new panel's and the page registered `document.xrbPanelResume` (Apps, Plugins and Settings), it
keeps its document, opens its event stream again and reads its data in the background; controls resume as soon as the replacement is ready (`ui/features/shell/panel-swap.js`). Otherwise, and always
on Hands, Debug and Calibration, it saves its view (`ui/shared/view-state.js`: scroll of panes and sidebars, focused field, text
typed but not saved) to `sessionStorage` and replaces the document at the same address. On Apps, Plugins and Settings
(`index.html` opts in with `data-background-swap`), Chrome first loads the new page out of sight with a speculation-rules
prerender (`ui/features/shell/background-swap.js`) while the old page keeps working: it scrolls, answers the pointer and keeps
**Restarting** moving, while sending controls stay paused. The hidden page reports through `localStorage`
(`ui/design-system/theme.js`) once it has drawn and its startup reads have finished (`data-panel-loaded`); the old page switches to it
as soon as no press, key or write is under way, and the shown page restores the saved view. A write from the old page
loads the hidden page again. A hidden page that has not drawn after 60 seconds, or not finished its reads 10 seconds after
drawing, is shown as it is. Where the browser cannot load it out of sight (another browser, the preload setting off, a
background tab, DevTools attached to the page, or no start within 3 seconds), the replacement restores the view once the
startup reads settle (`page-loading.js`); when the browser supports a same-origin view transition, it keeps the outgoing
frame and **Restarting** status visible until then, without a fade. If the browser skips the transition or the view
still is not ready after 20 seconds, the replacement shows loading feedback without a dialog. For Update, that
feedback is the same **Restarting** status, not a Loading card. Without a retained frame, the active view can show its
normal controls while plugin reads finish. It draws them from what the page last knew: the last plugin list that carried
its services (`panel.lastServices` in `ui/features/apps/loading.js`, saved also while a Rebuild is pending) gives the
platforms, package fields, Build and Publish, and each extension's last console tabs and run controls
(`panel.lastExtensions` in `ui/features/console/panel-extensions.js`) stand in, disabled, until the extension mounts.
An extension the new panel no longer serves goes when that answer arrives. The status clears after the active view's project and platform reads and
console contributions finish, including when the page resumes without a reload. This only applies to reloads
the panel initiates; it does not intercept the browser’s Refresh command.
While the product menu is open (or an item is hovered or focused), the panel also loads the sections a click would open (Apps,
Hands, Cameras and Debug, other than the page in view and sections the page switches to in place, at most four) out of sight with a speculation rule
(`ui/features/shell/section-prerender.js`), so the click shows a page that is already drawn. The rule is dropped 15 seconds after
the menu closes, and the pages are loaded again after a write in the page in view (not the Hands session's status posts, the Cameras capture heartbeat or log
lines) and when more than 30 seconds old at the next open. A page loaded this way holds its side effects until it is shown:
`ui/design-system/theme.js` makes it hold writes and start `setInterval` timers only at `prerenderingchange`, and code that opens
an event stream, calls the Hands session routes or repeats reads waits on `whenShown` (`ui/shared/prerender.js`). New page code
that starts such work must do the same; plain reads may run. Where Chrome does not prerender (the setting off, DevTools
attached to the page, memory pressure) a click loads the section as before. `test/section-prerender-browser.test.ts` records what hidden pages
request through a proxy, with Chrome reaching the page through its tab so prerendering stays on.
A restart that would stop a running app still asks first. A long-lived front keeps the public loopback port and forwards
HTTP, event streams and WebSocket upgrades to a private worker, preserving the public Host and Origin checks. A
replacement scans plugin declarations without constructing services while the old worker serves. The front holds new
requests and drains admitted requests before the old worker rechecks activity, closes its services and exits. Only then
does the replacement activate. If preparation fails, the old worker stays available and the page shows a failure
notice. Confirmed runtime-file work stops at a safe commit boundary before preparation starts. Restart is accepted
while an in-place package install or plugin setup runs, but preparation starts by itself only after setup finishes.
The old panel continues serving, including project settings saves that do not change replacement inputs. Other confirmed
work and live hand sessions stop at the switch; ordinary work started afterward delays transfer until it ends or a later
Restart confirms it. When a loaded front file changes, Restart closes the front and performs a full restart to load
the changed code. In-snapshot restarts retain the wrapper lease and never re-enter workspace copying; first provisioning
or an explicit source refresh is different from restarting an existing snapshot. On Windows, if a reader briefly
blocks replacement of the lease record, the wrapper waits for the record to be committed before spawning the next
child. An unsuccessful write leaves the previous phase in force.

Git metadata and build caches are excluded; CMake caches are not copied because they retain absolute source/output
paths. Process locks and partial temporary/preparing/importing generations are omitted too; authored dependency
lockfiles are retained. Private plugin signing directories (including control and temporary generations) receive metadata-only device/file-ID enumeration, never content reads/copies, so neutral hardlink aliases are refused before copying as well as symlink aliases and saved-JSON rebasing. Common keystore/secret filenames are also omitted in legacy or tool-created folders. Authored and installed dependency hardlinks, including pnpm's default links to an external content-addressed store, are materialized as independent copies when their file identity is not an indexed signing file. Signing identity checks apply first everywhere, including node_modules and prepared runtimes; those folders have no blanket exception. Snapshot preparation neither scans an external package store nor needs all of a non-signing file's external aliases. All snapshot audits and copies, including reuse, use one combined protected file-ID set from the source workspace, the runtime root and the existing snapshot, so an alias in one owner of another owner's identity is refused. Copies use checked open handles and recheck identity/link counts before and after reading. Snapshots made before this identity isolation must use explicit `--refresh` or a new `--workspace`: their independent copies have lost provenance and cannot be silently certified. Development signing identities live outside every sandbox, in the **development identity store** described below; refresh never copies credentials into the new workspace. The source's active leases are never removed or adopted by the snapshot. Internal package-manager links are materialized as independent files; escaping/cyclic links are refused.
Dangling links inside `node_modules` are reported and omitted without repairing the source; required missing
packages still fail through their normal diagnostics. pnpm's absolute virtual-store metadata is rebased to the
copy, and package-manager caches live under its isolated home, so later builds do not write through old store paths.
Saved JSON paths into the source workspace/runtime home are rebased only in the copy. This is **storage isolation,
not a sandbox for arbitrary trusted plugin/project code**: review explicitly configured external paths and services
before running hardware, publishing or scripts. The copy phase never installs dependencies. The explicit development launch's isolated runtime phase prepares
missing workspace/public dependencies and builds through the existing recipe before exposing the panel; it does not
install system prerequisites or acquire devices.
Private copies/binaries stay ignored and must never be committed or exported as public core content.

Rebuild uses a parent-bound native worker. It automatically recovers an unchanged host-build lock only when its
recorded process generation is proven gone, and logs that recovery; live or unsafe/unknown locks still block. Readers
only report readiness and do not remove locks. Restart and Quit refuse active Rebuild, Update, system installers and
queued or running publications, even with confirmation. Retry Restart or Quit after the publication ends. The
More menu explains why Restart is unavailable while publication is active. More also disables Restart while an app runs,
and Rebuild while an app or another Rebuild runs. A launch still starting or stopping blocks only Rebuild: Restart stops it
cleanly, so a stuck launch can always be restarted. Otherwise both stay available even when nothing needs them. Explicit
shutdown cancels and drains its owned maintenance cleanup. A restart racing browser preflight is not shown as a failed build, and real Rebuild
failures wrap their full summary.

Focused regression commands: `node --test packages/control-panel/test/dev-launch.test.ts packages/control-panel/test/dev-workspace.test.ts packages/control-panel/test/env.test.ts` and `node --test tools/panel-bootstrap/test/runtime.test.mjs`.
Lock/restart checks: `node --test packages/control-panel/test/host-build-lock.test.ts packages/control-panel/test/rebuild-restart.test.ts` and the opt-in `packages/control-panel/test/rebuild-restart-browser.test.ts` with Chrome configured.

Rebuild prepares only the entries the preparation checks report missing or outdated, the same checks Run, Build and
the development startup use: workspace packages, application components (their input fingerprint) and the host with
the selected plugins (`nativeRebuildNeeded`: the host receipt's source fingerprint and each plugin's source times
against its last successful build). Each entry it skips writes `Application components are current: skipped.` or
`Host and plugins are current: skipped.`; the working-copy refresh happens as before. When application components
were rebuilt, the new generation's publishers, packagers and bundled panel tools replace the old ones in place: the
old services are closed first, the log says `Plugin services reloaded in place: <plugins>.` and the panel does not
restart (see [publisher plugins](publisher-plugins.md#loading-new-code-without-a-restart) for the `xrBuild.reload`
declaration). The panel's own code is checked against the process start, a service loaded from a generation against
its load (`/api/panel` `outdated`). Rebuild still restarts after workspace packages were installed, when the panel's
own code or a workspace-origin plugin's executed code changed, and when a swap falls back (its log line says why).
`XRB_PLUGIN_RELOAD=restart` restores the restart after every plugin services reload, in either panel. Focused checks:
`node --test packages/control-panel/test/plugin-reload.test.ts packages/control-panel/test/panel-freshness.test.ts`
and the swap cases in `rebuild-components.test.ts`.
When the host and plugins are current, Rebuild also asks each selected plugin's `native-rebuild` contribution whether
it is current (its optional `nativeCurrent(context)` export, in a fresh worker; one without it is never current) and
runs only the contributions when one is not, such as a missing or outdated camera bridge. Run and Build do not ask.
Background rebuilds (the keeper in `src/background-rebuild.ts`; the rebuild feature in `src/features/rebuild/service.ts`, wired in `Panel`): a keeper schedules a check 2 s after the last
watched change (app folders, core sources, plugin sources, components; noise such as `node_modules`, build output and
backup copies is filtered), at panel start, when a job or run ends and after a request that changes something. Only
the content checks decide. When the panel is fully idle it starts one job per stale piece in preparation-list order
(`Background: …`, `Job.background`), refreshing only unedited core copies. A person's job or non-passive request calls
`cancelBackground()` first (Cancel on a job in Jobs is exempt) and counts as not idle until it is answered; the panel
re-checks idle right before it admits a job. A cancelled job is not a failure; one a person cancelled in Jobs (`Job.cancelledByPerson`) holds its piece like a failure until a file in its areas changes. A piece whose job failed, or whose job
finished and left it stale, waits for its areas to change after that job. A check that finds the panel busy looks
again after 5 s (the Headset frame report is a passive request too, and the Apps page's `servicesWait` ignores a service reload while only background jobs run, so Build and Publish stay pressable: Build does not wait for the setup check then), as does one that could not read an app's files for the moment (EBUSY and similar): that app is
neither built nor released from its hold, and the other pieces go on. A restart a background job needs stays owed until a check finds the panel idle, then uses the quiet
restart, at most once in two minutes. It is off in
test runs (any `node --test` process, managed or plain; a plain run ignores the saved setting) unless `XRB_BACKGROUND_REBUILD=on`; `GET/POST
/api/background-rebuild` read and save the setting; `POST /api/background-rebuild/retry` forgets failed pieces and checks again. A real failure stays in Jobs and shows one dismissible toast with **Open logs** per distinct diagnostic until repaired; it adds no status item. Watched inputs changing during preparation supersede the job and schedule a new debounced check. Explicit Rebuild, Build and Publish still refuse mismatched inputs. Run, Build and Publish started over out-of-date components open no dialog; their step (`preparationStepText`) shows in the header caption or the button's spinner, and the progress dialog opens only on failure or from Jobs (`quietJobs`). Tests: `background-rebuild*.test.ts`, `background-failure.test.ts`.

**More → Rebuild** (`POST /api/host/rebuild` with `{ "all": true }`) is the same job kind,
dialog, guards and Cancel, with `force`: it rebuilds application components into a new generation and compiles the
host and plugins even when they are current. A host build whose portable fingerprint equals the published runtime's,
while that runtime still matches its receipt, keeps the runtime (`Host output is unchanged: keeping runtime r-…`)
instead of copying and verifying it again; any other output publishes a new verified runtime. A comment-only source
change still changes `app-host.exe` (its PDB records source checksums), so it publishes a new runtime.
After the host steps, **More → Rebuild** brings the workspace apps up to date: each live workspace app with a build
script whose core copies differ from this core, whose install after a refresh did not finish, or whose browser output
has no matching build receipt gets the app's own Rebuild (core copies with backups, install, browser output). Current
apps are skipped with a line, each app's lines start with its name, one app's failure does not stop the others, and
the log ends with `Apps: N rebuilt, N current, N failed`. `GET /api/host` lists `appsNeedRebuild` (read in the
background at most once a minute); background rebuilds bring them up to date. Focused check:
`node --test packages/control-panel/test/rebuild-all-apps.test.ts`.

### Local Headset Run

With Headset selected, use **Cable** or **Wi-Fi** and enable **Dev server** for source edits. The initial check or a transport change shows a spinner in the **Cable** or **Wi-Fi** dropdown and disables Play until the panel reads the selected connection's status. Set up XR Build's Android platform-tools and authorize USB debugging first. **Built** reuses current app output and prepares it when stale; neither path publishes or builds an APK for your app.

With **Cable** chosen, the panel confirms a brief missed reading before showing **Disconnected**. An attached headset that reports sleep shows **Asleep** in yellow; this does not change what Play does.

With **Wi-Fi** chosen, a Quest this PC reached over Wi-Fi before reads **Disconnected** while it does not answer, yet Play stays on and there is no runtime Install offer. Play then waits for that same Quest, checked by its fingerprint, and tries it again about once a second until Stop while its link is offline, not ready yet, or drops before the run holds it. A refused authorization, any other error or a different Quest at the address ends Play at once, and another Quest is never used instead.

Play opens a scoped top-level app page in **Meta Browser** unless this PC's optional **XR Build Dev** launcher is verified on the headset. In the browser, press **Enter** on the app page. The panel's **Running** label can mean the page has loaded; the first immersive frame has its own log line. With XR Build Dev, Play attempts automatic immersion and falls back to Meta Browser if it cannot start. If Android accepts the browser launch but the page does not finish starting within 30 seconds (45 with Dev server), the panel releases the failed run and shows the reason under the Headset controls. **Retry** starts a fresh Run with the current settings. A loaded page can wait for Enter without this deadline. **Logs** shows the stages each path reached, including browser launch acceptance, page readiness, and the final failure or first immersive frame. Dev in-place updates keep the session where supported; a full reload uses a fresh draw, with Enter again on the manual path. **Stop** revokes the page's launch permission, asks it to leave XR, closes the owned tab when it can, and releases only this run's mappings and server. It never force-stops Meta Browser.

Over the cable or Wi-Fi, Play reads the headset's power over adb first; over Wi-Fi it does so once the Quest answers. Opening the page on a sleeping headset was observed to crash Meta's browser, so Play sends Meta's simulated put-on, waits until the headset is awake and opens the app once; an awake or unreadable headset starts at once, and Stop while waiting opens nothing. Play hands the proximity sensor back once the app's page has loaded in Meta Browser, once XR Build Dev draws its first immersive frame or gives way to Meta Browser, at Stop and after a failed start. XR Build Dev's page asks for XR by itself, and on a real Quest that request went unanswered when the sensor was handed back just as the page asked, with nobody wearing the woken headset. If the headset could not be reached for a hand-back, it is handed back at the next headset connect or panel start, and a launch that never loads a page hands it back after 60 s. One owner per Quest holds the sensor, through the existing cross-process lock. See [PC checks](pc-checks.md) for the `wake` check.

**Install** is optional. It uses the provisioned Headset Build toolchain after you accept the **Meta Platform Technologies SDK License Agreement**, verifies the pinned Android Browser Helper, and builds the separate launcher offline. The launcher is signed for this PC; a copy signed by another PC is not replaced. See [Headset packager setup](../embedded/plugins/platform-headset/README.md#local-headset-run) for key storage and licence details. Play wakes a sleeping headset before opening the app, over either connection (see above). A confirmed fresh crash before the document loads can trigger one retry, then fallback. This cannot dismiss the system crash dialog.

To reduce startup work, the panel can prepare a dormant panel-owned worker and reserve a local gateway while the app is selected. The worker does not listen or execute the app's Vite config, dependencies or startup hooks until Play. Play rechecks ownership, the selected connection and the current app settings; starting Vite overlaps the headset transport checks. Current Built output uses its admitted document; Dev can bundle watched SDK entry points, and the local gateway negotiates gzip for eligible assets. Startup logs show the milestones, and `%LOCALAPPDATA%/XRBuild/headset-startup-timings-<panel-port>.json` keeps up to 20 summaries per port (mode, transport, outcome, durations and transfer counters), without launch URLs, device IDs or receipts. These are local diagnostics, not package-launch or simultaneous-input acceptance.

Embedded installs (application components, embedded project builds and working copies) share one pnpm store per lock
file: `build/embedded/e-<core key>/store-<key>` in the workspace, where `<key>` hashes the lock file's bytes and the
pinned package manager. The install stays frozen with scripts and pnpmfiles disabled and files copied into the
generation. Once an install from a store succeeded it writes `.xrb-store-complete.json`, and later installs run
`--offline` after checking every stored file against its content address; a damaged store or a failed offline install
removes that store and installs online once. In `units` scope a component rebuild from a complete store installs only
the plugin packages, the workspace packages they depend on and the workspace root (`--filter=<name>...`,
`--include-workspace-root`, logged as `Installing only …`):
pnpm still checks every importer against the frozen lock file, nothing reads app dependencies from the service
runtime, and a failed narrowed install renews the store and installs everything. A first install, a damaged store and
`whole` scope install everything. An install holds the store's lock (`store-<key>.lock`) for all of this,
so another job installing from the same store waits; cleanup never removes a locked store. A generation that already
had its own `store` keeps it. Cache cleanup
(`GET`/`DELETE /api/plugins/cache`) keeps the current lock file's store and offers the others with their size.
Focused checks: `node --test packages/control-panel/test/rebuild-components.test.ts
packages/control-panel/test/host-runtime-reuse.test.ts packages/control-panel/test/embedded-package-store.test.ts
packages/control-panel/test/cache-maintenance.test.ts`; `packages/control-panel/test/component-install-real.test.ts`
installs the real core twice (network for the first install) and imports every bundled plugin service module from the
narrowed generation.

What makes embedded output stale depends on the rebuild scope (`XRB_REBUILD_SCOPE`). With `units`, the default of the
development panel (`XRB_DEV_SNAPSHOT`), every workspace package has its own fingerprint: its files, the shared inputs
and the fingerprints of the packages it depends on. A file belongs to the deepest package folder that holds it; a file
of no package (root manifests, the lock file, docs, plugin folders without a `package.json`), the core packages an app
can import (`sdk`, `ui-kit`, `react`, `app-icon`) and the dependency pins are shared and invalidate everything.
Application components follow the shared inputs and the plugin packages (under `plugins/`) with their dependencies,
and their rebuild builds only those packages, so an app change asks for no Rebuild. An app's cached build and working
copy follow that app's package; a static app without a package follows the shared inputs. The panel's own build source
files enter as `COMPONENT_RECIPE` in `embedded-inputs.ts`: `test/embedded-recipe.test.ts` fails when one changes, until
the number is raised (output could differ) or the recorded hash is updated with a note. With `whole`, the user panel's
default, one fingerprint covers everything, as before. Receipts made with one fingerprint are rebuilt once after
switching to `units`, and the job log says so.

Plugin discovery still checks the current build receipt, lock and installed generation. For an unchanged generation, the
panel may reuse the component fingerprint after a fresh content walk matches all the source inputs. It rechecks the
source identities and receipt before using that result. A mismatch or an unstable check falls back to full workspace
planning and validation. Nothing is cached on disk.

Focused checks: `node --test packages/control-panel/test/rebuild-scope.test.ts
packages/control-panel/test/embedded-recipe.test.ts packages/control-panel/test/component-scope.test.ts
packages/control-panel/test/app-scope.test.ts packages/control-panel/test/rebuild-equivalence.test.ts`.

Rebuild writes how long each step and its main parts took as job lines `<label>: <seconds> s` (also for a step that
fails or is cancelled) and ends with `Rebuild took <seconds> s: <label> <seconds> s, …`. To measure Rebuild in five
fixed cases (first build, nothing changed, one plugin file, one app file, one host source changed), run the
disposable benchmark, which is not part of `pnpm test` and never writes to the checkout:
`XRB_BENCH_ROOT=<new empty folder outside the checkout> node packages/control-panel/test/fixtures/rebuild-bench.ts`.
Its header comment lists the cases, options and output format; speed changes compare against the same cases. Set
`XRB_REBUILD_SCOPE=units` to measure the development panel's per-package fingerprints; the header names the scope. It runs
plain Rebuild's recipe (the native step only when it is outdated), including the panel's in-place `plugin services
reload` after application components, and once per run times a `panel restart` (a new panel process until its first
`/api/panel` answer) and a warm handoff gap (last old ping to first replacement ping, with failed probes counted).
`XRB_BENCH_RESTART=0` skips both; the measured results of each speed change are in
its OpenSpec design file.

### Development reload of the panel UI

In developer mode (the XR Build Dev shortcut, an explicit repository workspace and this development launcher) the
panel watches its own browser assets, `packages/control-panel/ui/`, and tells open panel pages which files changed.
Only files a page loads count (stylesheets, pages, scripts and fetched data files such as `hands-suzanne.json`):
dotfiles, editor temporary names (`*___jb_tmp___`, `*.swp`, `*~`) and files no page loads (`*.d.ts`, Markdown,
fixtures) are ignored, so an editor's safe write of a stylesheet still swaps it in place.
A saved stylesheet is swapped in place once the new copy has loaded: no page reload, open dialogs and form input stay;
if the new copy fails to load, the page keeps the old one and marks **Restart** in the existing bottom-left status
bar. A stylesheet not loaded by the current page also marks Restart. A stylesheet saved together with page files, while
a page swap waits, or while an Update runs is not swapped on its own: it comes in with the page swap, so the old page
never meets class names its markup does not use, as after a pull that renames classes. Page, script and data changes
swap the page automatically after dialogs, menus, job starts, pointer drags and a running Update finish, through the
same document handoff as Restart: on Apps, Plugins and Settings the new page loads out of sight and replaces the old one once ready, with no
label, and a further change while it loads starts that load again. Elsewhere, or where the browser cannot load it out of
sight, the status bar shows **Reloading** and the outgoing frame is held until the replacement is ready. Either way
the saved view is restored, including typed text and scroll. The server continues running; each open tab swaps independently.
A server-code change still marks Restart and restarts the server.
There is no module hot replacement. Server code (`src/`) still needs **Restart**, and plugin tools served from
elsewhere are not watched. An ordinary launch has no watcher. The shared `assets-changed` signal still names changed
browser assets; the client listens on the stream the page's console already uses and opens no connection or job-status
request of its own. A save never starts a build, install or job.

Focused regression commands: `node --test packages/control-panel/test/dev-panel-reload.test.ts` and, with
`XRB_TEST_BROWSER` set to Chrome, `node --test packages/control-panel/test/dev-panel-reload-browser.test.ts`.

Public production TypeScript is checked with `pnpm check:types` (exact pinned compiler/type packages, strict no-emit,
Node-compatible erasable syntax). Root `pnpm test` runs it before suites; private/embedded package workspaces remain separate.
Public embedded/contracts/dependency changes select the Windows frozen/types/compiler boundary lane; full managed host
and selected bundled native rebuilds keep the nightly/manual lane. Never describe disabled remote Actions as acceptance.

The hosted control-panel groups run the Hands mesh viewport checks (`test/hand-session-mesh-browser.test.ts`) in their ordinary glob, with the Chrome and the Release mesh supervisor they configure.

### Test and native-check scratch

Use pnpm test:focus or pnpm native:check; they consume DELIVERY_SCRATCH, otherwise the documented per-run fallback, and clean output unless --keep is requested.

- `pnpm test:focus -- <node --test arguments and files>` runs `node --test` in one owned run folder `r-<6>` with a
  private `.xrb-run.json` marker. The parent is an explicit `XRB_TEST_ROOT` (a parent folder, never deleted itself),
  else the workflow's `DELIVERY_SCRATCH`, else the one repository fallback `%ProgramData%/XRBuild/s` on Windows
  (`$XDG_CACHE_HOME/xrbuild/s`, normally `~/.cache/xrbuild/s`, elsewhere). The run's tests see `XRB_TEST_ROOT`,
  `APP_TEST_ROOT`, `TEMP`, `TMP` and `TMPDIR` pointing at the run; your own shell's settings are unchanged. Nested
  test commands reuse the same run.
- `pnpm test:files -- <test files>` runs each file the way its own CI job does, in the same kind of run: a file its
  package's test script runs with tsx runs with that package's tsx from the package folder, every other file through
  `pnpm test:focus -- --test-concurrency=2` from the root. A file whose package tests only in a workspace of its own
  (embedded projects) is refused before anything runs. The files lane of `ci-lanes.yml` runs each round with it.
- `pnpm native:check --source=<dir> [--target=…] [--test=<exe>]… [-- <node fixtures>]` configures and builds out of
  tree in `<run>/b`, runs the named test executables and downstream fixtures (`--env=NAME[=<file>]` points a fixture
  variable at the build output), then removes the run. It never moves the product host cache, plugin install roots,
  receipts or published runtimes. An explicit `--build-dir` is yours and is never deleted.
- When a `pnpm test:focus` command fails or is stopped, every process still using a browser profile (`--user-data-dir`)
  inside its run is ended first (Windows), since a test file stopped from outside never ended its browsers.
- The run is removed after success, failure and Ctrl+C, after the child has exited; its exit status is kept, and a
  removal failure is printed and makes a passing run fail. The run's marker goes last, so a run that could not be
  removed stays recognizable. `--keep` or `XRB_TEST_KEEP_OUTPUT=1` keeps it and prints where (its marker records
  `keep`); kept workflow output still follows the workflow's own task cleanup.
- On Windows, each run in the fallback also removes what earlier runs left there: runs whose command was killed
  before its cleanup, and `<prefix>-<6>` test folders of tests run without the runner. A marked run of yours goes
  once its recorded processes have exited and nothing in it changed for 15 minutes; an unmarked folder (or a run
  without its marker) once nothing in it changed for a day. Nothing goes while a running process names it on its
  command line (a browser's `--user-data-dir`) or while Windows refuses to rename it (a file in it is open, or a
  process works in it); the rename to `.xrb-removing-<pid>-<name>` also claims it, so two runs never remove the same
  folder. Kept runs and other users' runs stay. The removal runs alongside the tests; a run that ends sooner waits
  for it until 10 seconds after its start and leaves the rest to the next run. It prints one line for what it removed
  and one for what it could not. Workflow scratch and an explicit `XRB_TEST_ROOT` are never swept: their owners
  clean them.
- Paths are checked before anything runs: the real parent must be a plain, unaliased, writable folder (no junction,
  short 8.3 name or substituted drive) outside the checkout's sources, short enough for the 196-character public
  build fixture tail within 254 visible characters (so at most 48 characters). If `%ProgramData%/XRBuild/s` cannot be
  created, ask an administrator to create it writable for you, or set `DELIVERY_SCRATCH`/`XRB_TEST_ROOT`; no other
  location is chosen for you. `--path-tail=<n>` declares a shorter fixture tail for runs that do not build the public
  fixture.
- New and migrated tests allocate temporary folders with `temporaryDirectory(t, { prefix })` (or `temporaryDirectorySync`) from
  `@xr-build/test-runner/temp`: one short `<prefix>-<6>` folder directly below the run, removed when the test ends
  after resources registered with `onTeardown(t, close)` have stopped. Keep suppresses deletion, never shutdown.
- Task scratch itself (`DELIVERY_SCRATCH`, its marker, crashed-task aging and finish cleanup) belongs to the delivery
  workflow; this repository adds no task manager or sweeper there. A run left by a crash is removed with its task.

Tests: `node --test "test/**/*.test.ts"` in `packages/sdk`, `packages/ui-kit`, `packages/app-icon`,
`packages/control-panel` (Node runs the .ts directly; no TypeScript parameter properties, type stripping refuses
them). The control-panel package's `pnpm test` bounds file parallelism to two workers without changing test deadlines
or within-test competing writers; `node --test` in `tools/fetch-deps`, `tools/name-guard`, `tools/vendored`, `tools/worktree`,
`tools/pr-automation` and `tools/public-history` (`pnpm test` runs them all); `pnpm check:names`. `tools/pr-automation/ci-policy.test.mjs`
plans changes with the shared planner in `XRB_WORKFLOW_HOME`; a local run without it skips that test, a CI run fails.

The [offline hand stability benchmark](hand-stability-bench.md) compares recorded raw and SDK poses, all 20 bone
length variations, angle jumps and seeded fault recovery. It emits tables/JSON and accepts extra pure correction
variants, including independently configured columns, without changing runtime behavior or starting devices.

Live core runtime: while an embedded app (UI Kit, Launcher) runs with **Dev server** checked, the panel mirrors
edits to `packages/runtime` (its `package.json`, `README.md` and `src/`) into that run's working-generation runtime
copy, so the dev server hot-reloads UI kit, theme and SDK changes without a rebuild. The run log names the link and
each mirrored file. Each replacement is staged beside its destination and published by rename, so readers see a
complete old or new file, never a temporarily empty manifest or partial module. On Windows the panel retries briefly
when a reader blocks the rename. If replacement still fails, the panel keeps the old file, removes the staging file and
rechecks that path on a later pass while the run is active, even if it is not saved again. The copy catches up to the
core runtime, so the next Run or Build accepts it. Built runs, packaging and custom projects' own `runtime/` copies
are never mirrored.

Workspace apps' core copies: an app made by Copy or Duplicate carries its own `runtime/` (`"@app/runtime":
"file:./runtime"`) and `libraries/<name>/` copies of the component libraries it uses. **Rebuild** always brings
every copy that differs to this core's version (the job log lists changed, added and removed files), records the written
file hashes in the app's `.app-core-copies.json`, then installs and builds. Runtime text is written with LF on refresh;
checkout line endings alone do not refresh a current runtime. Older recorded hashes match the original bytes or
uniform LF or CRLF; a historical mixed-ending hash may not match after Git converts the file. A copy is unedited when
it matches that record or, if unrecorded, content the core's git history held. A copy with the app's own changes is
still replaced, but first moved to a timestamped backup beside it (`runtime.backup-YYYYMMDD-HHMMSS/`, `libraries/<name>.backup-…/`, without its
`node_modules`); the job log names the changed files and the backup. Copy back what you need, then delete the backup:
installs, Copy, Duplicate, source exports and packages leave these folders out. There is no separate replace command.
The new copy is written beside the old one and swapped in by rename, never through hard links.

**Live workspace dependencies.** Restart the panel once after updating it, leave **Dev server** on and Run the app.
In browser and native runs the panel starts the app's Vite with its existing config and links declared runtime, UI Kit
and component library imports to this checkout. Saving an imported source file triggers a hot update or page reload.
The run log names the copies bypassed, including older or edited versions. No copy or `.app-core-copies.json` is
changed. While the server runs, those differences alone don't light up Rebuild; other apps, unfinished installs and
stale output still count. Stop ends the link. Turn Dev server off to use the built app. Rebuild still updates the
copies for non-dev runs, packages and publishing. The managed Vite watcher skips `.artifacts`, `.cache` and
`node_modules` directories anywhere inside the app. If a watched file is locked and the watcher reports an error,
the dev log shows the error without stopping the server. Custom servers, compound scripts and scripts already
passing their own `--config` keep their normal startup.

Use the CMake bundled with VS Build Tools
(`Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe`) if none is on PATH.
Host options use `--name=value` only (`--url=`, `--app-dir=`, `--display=`, `--input=`, `--platform=`,
`--plugin.<name>.<key>=<value>`, `--plugin-dir=`, `--display-fallback=desktop`, `--config=`, `--list-plugins`,
`--view=2d` (start a stereo display in 2D), `--camera-projection=perspective|orthographic`, `--record-hands=`, `--camera-view=on`, `--exit-after=`, `--icon=`,
`--render-icon=`, `--icon-size=`, `--status=stdout`). Without a role option the host reads `--config=`, else
`<exe>\app.json` (packages have one), else desktop + none, standalone. The panel runs a project with
`--config=` holding its manifest's `{ input, display, platform, plugins }`. Built-in provider keys:
`--plugin.replay.file=`, `loop`; plugin keys are in each plugin's docs in the workspace.

### Windows package storage

Logs: when the panel runs the host it passes `APP_HOST_DATA_DIR` (`%LOCALAPPDATA%\XRBuild`, where the browser cache stays) and
`APP_HOST_LOG_DIR`, the workspace's `logs\apps\<app id>`, so each app keeps its own `host.log` and `cef.log`; the panel's own
log is `logs\panel\control-panel.log` there. A new Windows package freezes the optional Domain of its admitted Desktop Run values (the Other tab, saved in Desktop Run presets, shared by
Station builds) and its package ID. An unassigned package uses `%LOCALAPPDATA%\Apps\<package ID>`; a package assigned a domain uses
`%LOCALAPPDATA%\..\LocalLow\<domain>\<package ID>`. Windows resolves both known folders directly; the `..` notation is
only a convenient way to show their relationship on a standard profile. The folder button inside Domain opens the Domain's own
folder (`LocalLow\<domain>`) when a Domain is set and the package's folder when none is, resolved the same way. It creates
nothing: while that folder is missing the button is disabled with **Folder not created yet**, and it enables once the folder
appears. A bare standalone host uses
`%LOCALAPPDATA%\Apps\Host`. Panel overrides keep their existing behavior. Windows Desktop and station package titles
and IDs must not contain Cyrillic letters or exceed 64 UTF-8 bytes; Build reports the title when it rejects one.

No other root is copied, moved, deleted or used as a fallback. If the selected Windows package folder has files but no
complete ownership marker for that package, the host renames the existing entries into a `backup-<yyyyMMdd-HHmmss>`
folder inside it. Unity saves and logs, or an earlier host's cache, stay in the backup while the package starts with a
fresh cache and logs. A folder with a complete matching marker keeps its data; an empty folder needs no backup.

The host records the move before moving anything and finishes an interrupted move on the next start. If a move fails,
for example because Unity is still holding `Player.log`, the host puts back the entries it already moved and shows
**App storage** instead of starting. Close programs using those files and launch again. If a move back is blocked,
the host keeps the recovery note and the remaining files. Leave the backup and `.backup-in-progress` together for the
next launch. The host refuses reparse points (including junctions), a mismatched ownership marker and inaccessible or
conflicting recovery paths. It does not merge or replace existing files.

The standalone Host and panel overrides do not use this backup. Existing packages retain their frozen `dataFolder`
behavior, including its legacy migration; the old workspace setting remains saved but no longer controls new Windows
packages. Domain names must not contain Cyrillic letters.

The panel confirms **Session closed** with bounded health and preparation probes, not the maintenance-status read.
After closure, recovery waits for `/api/panel` rather than only a live ping. The shell, job and package reads and Stop do
not wait for plugin discovery. Apps and plugin inventory can render with the loaded metadata and refresh in place. Background
checks show no **Checking plugins…** progress notice in the status bar or a toast. Discovery errors and refused
actions still use the existing notifications.
With no job running, Run settings receipts, panel extension reads and other fresh-service reads wait for the in-flight
check. While a job runs they answer at once from the loaded plugin services and extensions: a check cannot replace those
until the job ends, and a page polling extensions would otherwise hold all six of the browser's connections to the panel,
so its ping could not get through and it showed **Session closed**. Only freshness-dependent actions have the 10-second
deadline; they refuse with retry guidance without starting a second scan or replaying the action.
A page read starts a new discovery only when the last one is over 30 seconds old, or over one second while plugin
services wait to load a found change or report a problem. An action that installs, sets up, removes, builds, runs or
publishes, or uses a plugin service, rescans first. Settings writes, Hands edits, running-app and preview controls,
activity lines and photos change no plugin file and need no fresh plugin data, so they answer without a scan; the route
table in each feature's `routes.ts` says which is which. Open pages poll gated reads
several times a second, so a shorter age keeps discovery running most of the time.
When diagnosing, try `/api/ping` and `/api/run/state` first. Discovery lasting over two seconds writes stage
timings to the workspace's `logs\panel\control-panel.log`. If ping itself stalls, investigate the process or main thread instead.
Discovery is thousands of awaited file reads, and each waits for a turn of the panel's thread: CPU work on that thread
slows it many times over while ping still answers. A package build therefore hashes, copies and scans every file above
4 MiB on worker threads (`byte-workers.ts`); keep other heavy work off the panel's thread too.

An error panel or plugin code throws without anything catching it, or a promise rejection nothing handles, is written
with its stack to the same log (`kept running after ...`) and the panel keeps serving. When the worker still ends, or a
restart fails after the old worker handed over (`Panel worker did not release its services: <reason>`), the front keeps
the port, holds requests and starts a fresh worker: the log holds `[panel worker]` lines with what the worker printed
to its error output, `The panel worker exited unexpectedly (<code or signal>)` or the restart's reason, then
`Starting a fresh panel worker on the same port.` and `A fresh panel worker took over.` The job that worker ran is
lost. A second failure within a minute ends the panel (`handoff failed: ...`), and the page shows Session closed.

## Hard-won facts (keep)

- Pages on https://app.local are a "public" origin to Chromium: its Local Network Access checks silently drop the
  WebSocket to the host channel on 127.0.0.1 unless those features are disabled (cef_client.h).
- Only one host at a time (named mutex); CEF cache and input devices cannot be shared.
- The host is built with CEF's flags (`_HAS_EXCEPTIONS=0`, no RTTI). When a third-party library built without them
  was linked into it, the two nlohmann/json copies mixed and crashed with 0xC0000409; the host still compiles
  nlohmann with `JSON_DIAGNOSTICS=1` (its own inline namespace) and reads JSON only through the non-throwing helpers
  in `json_util.h`. Third-party code lives in plugin DLLs, which never share C++ objects with the host.
- A GUI-subsystem exe is not waited for by PowerShell's `&`: run the host with `Start-Process -Wait -PassThru
  -RedirectStandardOutput` to get its exit code and stdout.
- The host ends with `TerminateProcess` after its own cleanup: GPU/ML runtime unloads in plugins can hang process exit.
- A station agent may run elevated, so the apps it launches run elevated; CEF needs `--do-not-de-elevate`, or it
  relaunches through Explorer (killed on kiosks) and `CefInitialize` fails. XR Build only makes packages; running
  them on a station uses the station's own scripts.
- Tools read the host through a stdout pipe: `--status=stdout` writes `@channel <url>` once and `@status {json}` every
  second (page fps, frame time, latency, eye size, hands, clients). Stop a host with `taskkill /PID` (no `/F`): that is
  `WM_CLOSE`, the display's clean exit. Never `TerminateProcess`/`/F` first: it skips the display plugin's end and can
  leave a 3D display in 3D. Anything that kills the host outright does the same (e.g. closing a station agent's
  console window).
- The host is a GUI exe and must never attach to a console: started by a console agent it shared the agent's
  console, so Ctrl+C there killed it before the display's exit and the panel stayed in 3D.
- When the same plugin name is found twice, the host keeps the first (`<exe>\plugins` before `--plugin-dir=`) and
  rejects the other: plugin folders left next to a host by an older build hid the workspace's. The panel marks the
  host outdated for them. Managed Rebuild host leaves product-side files untouched and selects a clean user-cached
  runtime; cached legacy plugin folders are preserved outside the published runtime.
- App icon: one PNG per app (`icon.png` in the app's folder) is the package thumbnail (the packager decides its
  format) and the window icon (`app-icon.png` next to the exe, or `--icon=`); the built-in default is
  `native/host/src/app.ico` (`app-icon default-ico`). The app renders its own icon: `app-icon render --app <dist>
  --out <png>` runs `app-host --render-icon=` (hidden square view, `?app-icon=<size>`, transparent); the app shows
  only its subject and calls the SDK's `iconReady()`. The panel renders it when `icon.png` is missing (Render icon).
- `pnpm` on PATH needs corepack shims: `corepack enable pnpm --install-directory "$APPDATA/npm"` (no admin; plain
  `corepack enable` writes them into the Node install folder, which needs admin and a Node update deletes). The panel
  and `pnpm worktree` run `corepack pnpm` and work without them; scripts fall back to `node tools/<tool>/<tool>.mjs`.
- The dev rig GPU is an RTX 5090 Laptop; performance must be rechecked on an RTX 4070 station.
- After moving or renaming host or panel code, restart the control panel: a panel started earlier keeps its old code
  (it once launched a stale host exe that looked for a plugin's runtime in the wrong folder, error 126).
- After a host channel or SDK change, rebuild the apps (`dist/`): a bundle built with an older SDK may ignore
  messages it does not know (seen: no hand status until tracking ran).
- Windows file times move in ~16 ms ticks: a test that writes a file and checks its mtime changed must date it back first.
- Windows may hand out 8.3 short paths (`USERNA~1`) for the same folder as the long one: compare paths only after
  `realpathSync.native` (the name guard's hook does).
- Build target: a project's `target` is `host` (unset; app-host on a display with providers) or `webxr` (a standalone
  headset runs the app in its browser engine, no host, no providers). A packager declares `target` (default `host`);
  a `webxr` packager gets the web app, icon and identity only (`runtimeDir` "", no plugins). The headset's packager
  is a workspace plugin. Apps drive frames with `xrb.setAnimationLoop`: `requestAnimationFrame` stops in a session.
- 2D/3D while the app runs: the panel's 2D checkbox changes the managed mono camera over `kSetProjection`; on a
  display with a switchable session it also keeps the session and toggles physical mono/stereo over `kSetView`,
  confirmed with `kView`. `--camera-projection=orthographic` selects the initial camera and `--view=2d` starts a
  switchable display session in 2D.
  The panel's switch keeps the run's chosen camera: the session's reported mono/stereo state never changes it, and a
  change during the run is temporary (not saved).
