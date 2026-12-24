# Optional hand mesh plugins

## Declaration foundation

Installed plugins may declare one optional `handMesh` in `xrb-plugin.json`. This is a geometry-only sidecar, not another skeleton provider. Discovery reads metadata and checks the contained program file; it does not import code, query a binary, start a process, create settings or download anything.

```json
{
  "title": "Example mesh",
  "type": "plugin",
  "version": "1.0.0",
  "handMesh": {
    "version": 1,
    "id": "surface",
    "label": "Example mesh",
    "program": "runtime/mesh-worker.exe",
    "args": [],
    "settingsVersion": 1,
    "settings": [
      {
        "key": "quality",
        "label": "Quality",
        "type": "select",
        "default": "mid",
        "options": [
          { "value": "low", "label": "Low" },
          { "value": "mid", "label": "Mid" }
        ]
      }
    ]
  }
}
```

Identity is the catalog's qualified owner plus the local ID, for example `workspace:example/surface`; a label is not an identity. Existing enabled/origin selection rules apply, including conflicts. A disabled, conflicting, missing or unsafe program remains unavailable; it never wins by scan order. The program must be a regular unlinked file inside its plugin source root. No absolute/traversing paths, junction/symlink escapes or hard links are accepted. There is no ambient executable search.

The declaration permits at most eight settings with boolean, finite bounded number, or select types. Every field requires a valid default; number fields require finite min/max and select fields have 1–16 distinct options. Values are bounded to 2 KiB, and unknown keys require schema review. Text/path/credential/command fields, skeleton outputs, stage order and bypass policies are not supported. Installed code is trusted: these checks are not a sandbox or permission to distribute assets.

The global Hands profile stores `postprocessing: {version:1, selected:null | {owner,id}, settings:{...}}`. Selection is None or one plugin, workspace-global. Compatible managed desktop runs follow committed changes through the run gateway; legacy peers retain supported launch-time behavior with relaunch guidance. Per-plugin schema-versioned values remain when another plugin or None is selected. Mesh preference writes use the existing profile lock/revision/atomic writer, preserves source/adjustments/unknown fields, and checks the current catalog revision. Missing saved plugins remain identifiable rather than being replaced. The section is bounded to 8 KiB within the existing profile bound.

Declaration/discovery, profile persistence, optional desktop-run supervision and standard SDK mesh drawing are implemented. Rebuild the host and SDK-consuming apps to use run-only mesh metadata; older bundles keep skeleton input with mesh rebuild/relaunch guidance. Standard drawing automatically consumes valid final-pose mesh output, uses global bone colour with opaque single-sided lit skin independent of skeleton opacity, and respects `handVisual:false`. Hands live sessions use the same SDK visual and [bounded current-wrist compensation](hand-mesh-motion.md). Installing a declaration alone does not add a mesh: an explicitly selected, provisioned sidecar is needed. The selector is mounted in the Hands page's dedicated slot below Source.

See [the sidecar protocol](hand-mesh-protocol.md) for packet layout, bounded lifecycle, two-hand capacity and mandatory owner-loss cleanup. Missing/late/failed output visibly returns to the skeleton without delaying or changing interaction. Browser previews and ordinary published web visits remain skeleton-only. Verified hosted packages freeze the selected, explicitly redistributable layer for both content modes as described below; the package's exact published app can use it through authenticated top-frame admission, never an origin-wide grant. No processor or model is installed or bundled by default.

## Modern declaration example

```json
{
  "version": 2,
  "id": "surface",
  "label": "Example surface",
  "program": "bin/worker.exe",
  "args": [],
  "runtime": { "id": "surface-runtime", "generation": "g1" },
  "capabilities": ["final-pose-observations-v1", "live-configure-v1", "preparation-progress-v1", "joint-frames-v1"],
  "preparationTimeoutMs": 60000,
  "settingsVersion": 1,
  "settings": [
    { "key": "quality", "label": "Quality", "type": "select", "default": "detailed", "changeMode": "live",
      "options": [{ "value": "standard", "label": "Standard" }, { "value": "detailed", "label": "Detailed" }] },
    { "key": "device", "label": "Execution device", "type": "select", "default": "cpu", "changeMode": "reprepare",
      "options": [{ "value": "cpu", "label": "CPU" }, { "value": "gpu", "label": "GPU" }] }
  ]
}
```

This is the `handMesh` member, not a complete plugin manifest. Values/labels/available devices belong to the plugin; core does not discover a GPU or install anything. A capability omitted by the declaration is not sent as an optional frame extension. `joint-frames-v1` is such an extension: list it only if the processor reads each hand's 21 joint quaternions (present only when the layer chain's final output has them, otherwise absent; fit from `keypoints` alone then). The optional [thumb rest reference](hand-mesh-protocol.md#thumb-rest-reference) marks usable thumb roll within the same capability. Leave thumb fitting unchanged when the reference is absent. See the protocol for exact ready/configure/ACK/progress fields.

## Prepared user-home runtimes (declaration v2)

Runtime/model files belong to the **user's** `~/.xrbuild/plugins/<runtime.id>/<runtime.generation>/`, never the selected workspace, `XRB_HOME`, or the plugin source tree. V2 may declare `runtime:{id:"surface-runtime",generation:"g1"}` with a relative `program` inside that generation. The default root is always `os.homedir()/.xrbuild`; only an injected `userRoot` in tests changes it. Discovery and resolution write nothing and never install/download/import/query a program.

An explicit external setup contribution can use `meshRuntimeReceipt(owner, generationRoot)` from `src/hand-mesh-runtime.ts` to construct data, then publish `.app-hand-mesh-runtime.json` after its own authorized provisioning. Core provides no installer here. The complete version-one receipt contains `status:"complete"`, qualified `owner`, local mesh `id`, canonical source `source`, source `inputs` SHA-256, parsed `declaration` SHA-256, and `files:[{file,bytes,sha256}]`. The helper computes the canonical inventory; provisioners must retain that order. Source fingerprints exclude root `.git`, `node_modules`, `build`, `bin` and `dist`; immutable runtime inventories exclude only the receipt. Keep writable caches outside the immutable generation.

Discovery reads a bounded receipt and checks the launch file. Launch revalidates source/declaration identity and every inventoried output, refuses unexpected files, checks regular unlinked files/ancestors again, and uses the generation as cwd. Stale/incomplete/foreign/missing/modified/linked state is unavailable with explicit preparation guidance, never PATH fallback. These checks are consistency boundaries for trusted installed code, not a sandbox against a malicious same-user writer. Resolved paths and launch closures stay server-private and out of portable output. Source-contained legacy programs remain supported. Prepared runtime and source trees must be disjoint; use a distinct runtime ID when source is itself installed beneath the user's plugins directory, avoiding source/receipt self-inclusion.

## Setup export (`mesh-runtime-setup`)

A hand mesh plugin whose runtime is installed separately can export `mesh-runtime-setup`. The Hands Post-process tab then shows
**Prerequisite** and **Install** on its layer while the runtime is missing, or was prepared for another version of the
plugin source, and runs the setup as a panel job that Restart waits for. While the layer waits for Install, only Install
and the setting that asks for an optional runtime stay active.

The module exports:

- `plan()`: what would be downloaded, without downloading. Returns `consent`, `destination`, `downloadBytes`,
  `installedBytes`, `licences` and `items` (`name`, `version`, `publisher`, `licence`, `bytes`). The dialog shows sizes and
  licences, never URLs. Optional fields:
  - `input: { label, accept }`: one local file the person must choose, such as a licensed archive that cannot be
    downloaded (`accept` is a comma list like `.zip`). The dialog shows a file picker; the panel copies the file to
    `~/.xrbuild/setup-inputs/` for this install only and passes its path as `install({ from })`.
  - `python`: core's shared Python, declared in the manifest (below). `true` asks for a reusable environment and
    `install` receives `python` as its `python.exe`; `{ into: 'runtime', set?, interpreter? }` places Python inside the
    plugin's runtime folder and `install` receives `python.install(dest, { findLinks? })`.
- `status()` (optional): `{ cpu: { installed } }`, so the dialog can say the runtime is already installed.
- `install({ consent, core, workspace, owner, onProgress, from?, python? })`: installs the exact plan the person accepted.
- `refresh({ core, workspace, owner })` (optional): after a plugin source update, re-checks an installed runtime and
  writes a new receipt without downloading. Install calls it instead of `install` while the runtime is installed.

### Shared Python (`python` in xrb-plugin.json)

A plugin that needs Python declares it instead of shipping an installer for it:

```json
"python": {
  "version": "3.12.12",
  "wheels": [{ "name": "numpy", "version": "2.2.6", "sha256": "<64 hex>", "bytes": 12614190, "publisher": "NumPy (PyPI)", "licence": "BSD-3-Clause" }],
  "sets": { "gpu": { "index": "https://download.example/whl", "wheels": [] } }
}
```

Versions are exact and every wheel is pinned by SHA-256; `sets` are optional named groups with an optional https index.
Core downloads one pinned uv (checked by size and SHA-256) into `~/.xrbuild/python`, installs the exact standalone CPython,
and installs only the listed wheels with `--require-hashes --no-deps --only-binary :all:`. It never uses a Python or uv
already on the machine and changes neither PATH nor the registry. Whatever is not ready yet joins the Install plan and its
consent. A reusable environment lives in `~/.xrbuild/python/envs/`; a runtime placement copies the interpreter into the
plugin's runtime folder with a `._pth` file and installs the set into its `site-packages`, so the plugin's receipt covers
every file that runs.

### Progress

Every setup reports progress the same way, and core formats it, so no plugin needs its own wording. Call `onProgress`
with:

| Field | Meaning |
| --- | --- |
| `step` | Short lowercase name such as `download`, `unpack`, `self-check` (`[a-z][a-z0-9-]*`, up to 32 characters). |
| `done`, `total` | Both present for a measurable step. |
| `unit` | `bytes` (default) or `items`. |
| `detail` | The current item, for example a module name; single line, up to 80 characters. |

Core logs `download: 1.0 MB of 2.0 MB (50%)`, `self-check: 3 of 7 (42%) · torch` or `unpack…` in the job log. A byte
count can be reported for every chunk: core logs it once per whole percent, and the log shows it as one line of its step
that updates in place, which the step's next count, such as a closing `packages: 12 of 12 (100%)`, replaces. Item counts
keep one line per item. The dialog names the current step below its title. Percentages and times stay in the log, never
in the title. Malformed events are ignored. Report each item of a long step, such as each module a self-check imports,
so the person can see it is still working.

To count the install in the dialog title, `plan()` may return `steps`: the install's step names in the order it reaches
them, 1 to 16 distinct names, for example `['download', 'unpack', 'python', 'packages', 'self-check', 'receipt']`
(include the core's `python` and `packages` steps where they run). Core logs `Step 2 of 6: unpack` when a later declared
step starts and the title reads `Install prerequisites (2/6)`. The count never goes back, so a step reported again keeps
it, and an undeclared step leaves it as it is. Without `steps` the title shows no counter.

## Offline package payloads

A hosted Hand build resolves the app's committed preset once. None, a disabled layer and non-Hand builds add no mesh files. A selected layer must be enabled and available from the resolved catalog, with current schema settings and a fully verified runtime receipt. Missing/stale runtimes fail the build, never trigger installation or fall back to another layer. WebXR and web publication do not resolve this selection.

The source root declares `xrb-mesh-payload.json`, using the version 2 payload contract. `from: "runtime"` names only the verified prepared generation (or the source root for legacy declarations), not an absolute path or an ambient environment. Existing plugin-relative and pinned dependency sources are also supported. The launch program must be included. Every included destination passes the ordinary package path and leak gates; source trees, author receipts and credentials are not copied.

```json
{
  "version": 2,
  "files": [
    { "from": "runtime", "include": ["worker.exe", "models/*.bin"], "redistributable": true }
  ]
}
```

Keep manifests explicitly allowlisted, including interpreter libraries, model assets, configuration and licence notices required offline. `redistributable: false` is refused before output; do not mark assets redistributable without the necessary rights. There are no public embedded mesh plugins at present, and this contract grants no permission to export a private plugin/model.

The neutral runtime tree adds `mesh-supervisor.exe` and `hand-mesh/`, containing the declared payload and generated `mesh.json`. The latter replaces the author-bound receipt with relative program/cwd, fixed settings, protocol capabilities and SHA-256 inventory (including the supervisor). `config.json` points to `hand-mesh/mesh.json`; targets retain these paths relative to the host executable. Desktop extracts them beside the exe. Resolve-time catalogs, user-home paths, setup modules and the original receipt never reach the target.

The packaged host opens its authenticated loopback gateway, then checks exact runtime membership and SHA-256 asynchronously in **Verifying**, without delaying acquisition. Verification has a fixed five-minute limit, separate from the plugin's Preparing allowance; only after successful verification can the contained supervisor start and the full preparation clock begin. While Preparing, a processor that declares `preparation-progress-v1` has its latest valid `progress` and `step` reported in the page state, as in a panel run, so an app's loading bar fills the same way; an undeclared or malformed report is not shown. Progress extends neither limit. Initial consumer connection still has 30 seconds; admitted consumers and in-flight frames retain their existing two-second watchdogs. Stop, owner loss and expiry cancel verification and cannot launch a late processor. Current SDKs negotiate `verification-phase-v1` as a consumer state capability; older SDKs receive compatible Preparing state text. Processor capabilities and provider/pose layouts do not change.

Every file that runs must have exactly one link, so no other name can change verified bytes before launch or while the processor runs. A deployment agent that installs from a content-addressed store hard-links every file into the version folder instead. When the only refusal is that link count, the host copies the inventoried `hand-mesh/` files and `mesh-supervisor.exe` into the app's data folder, `%LOCALAPPDATA%\<exe name>\mesh\<first 16 hex of the SHA-256 of mesh.json>`; the copy keeps the exact `mesh.json` bytes, and a mismatch counts as a changed copy. It hashes each source while copying, and an unexpected or changed source file fails before anything is published. Work happens in a sibling work folder that is renamed into place, under a lock per app. Before writing anything the host checks that the volume has the runtime's size plus 256 MiB free and otherwise fails with `Not enough disk space for the mesh runtime: need <n> MB, free <m> MB`; this applies to a hard-linked loose install as well as to an archive. The host copies and verifies through extended-length (`\\?\`) paths, but the processor (for example an embedded Python) gets plain paths and may not be long-path aware. So before copying, the host refuses a runtime whose longest copied path would exceed 259 characters and logs `Private mesh copy path too long: <n> characters for <file>`. Nothing is copied, and every start refuses the same way at once. With the field runtime's deepest file about 150 characters below the version folder, the longest path is `LOCALAPPDATA + 1 + exe name + 6 + 16 + 1 + 150`: 247 characters for a 60-character LocalAppData and a 13-character exe name, leaving 12 characters to spare. The host then runs the unchanged single-link verification on the copy and starts the supervisor and processor only from it. Later starts verify and reuse the copy; a changed or linked copy is rebuilt once. If a freshly made copy fails verification, the host records `<key>.failed` next to it and later starts of the same package fail at once with that cause instead of copying again; a changed package uses a new key, and deleting the app's `mesh` folder retries. Other generations are retired when they are not in use. The first start costs the runtime's size on disk (about 1.1 GB for a full CPU mesh) and the copy time. The verification limit grows by a fixed 15-minute copy allowance, and copy progress fills the page loading bar (`step: "runtime"`) while Verifying. Ordinary single-link installs, such as Desktop, run in place. A hard-linked loose mesh that declares a prerequisite still reads its prerequisite resources from the install and refuses them there when linked. An archived mesh reads them from its verified copy (see [Archived mesh runtime](#archived-mesh-runtime)). Every mesh failure, including background verification, is written to `host.log` as `[mesh] Failed: <reason> (<cause>)`; the cause names at most a package-relative file. A failed run reports no loading progress. The copy also logs `[mesh] Private copy made: <key>, <files> files, <bytes> bytes, longest path <n>, <ms> ms`, `[mesh] Private copy reused: <key>` and `[mesh] Private copy failed verification (<cause>); rebuilding`.

### Archived mesh runtime

A full CPU mesh runtime is about 8,000 files. A device-management service can need half an hour to import a package with that many members, so a packager target may opt in to receive the runtime as **one file**: it declares `meshArchive: { version: 1 }` (see [Packager setup](packager-setup.md#archived-mesh-runtime)). Targets without that declaration keep the loose tree, and the host runs both forms.

- **Format `zip-stored-v1`.** `hand-mesh/runtime.zip` is a classic ZIP whose members are exactly the `files` inventory of `mesh.json`: every member stored (no compression), general-purpose flags exactly `0x0800` (UTF-8 names), version 20, no extra fields, comments or folder entries, external attributes 0, the fixed time 1980-01-01 00:00, names sorted by UTF-8 bytes, members contiguous from offset 0, then the central directory and the end record with nothing after it. The same closure always gives the same bytes, so the digest is stable across builds. Stored data needs no inflater in the host (plain reads, CRC-32 and the BCrypt SHA-256 it already uses), and the package gates read each member's bytes as the loose file it replaces. The package container (for example the upload ZIP) still compresses the archive, so the upload size stays about the same.
- **Limits.** At most 32,768 members (the mesh inventory limit, below the classic ZIP limit of 65,535) and an archive below 4 GiB. Build refuses a larger runtime before writing anything, naming the limit: `Mesh runtime has <n> files; an archived runtime holds at most 32,768 ...` or `Mesh runtime needs a <n> MB archive; an archived runtime must stay below 4 GiB (the classic ZIP limit)`.
- **Digest.** `mesh.json` keeps its `files` inventory and gains `"archive": { "format": "zip-stored-v1", "file": "runtime.zip", "sha256": "<hex>", "size": <bytes> }`. `mesh.json` itself is in the package inventory and its bytes are the private copy key, so one hash pins the archive, every file and the supervisor. No runtime file may be named `mesh.json` or `runtime.zip` (any case): Build refuses it, the package gate refuses such a member and the host refuses such a manifest.
- **First start.** The install's `hand-mesh/` must hold exactly `mesh.json` and `runtime.zip`; the archive may be hard-linked, because the host only reads it. Nothing runs from the install. Under the private-copy lock the host checks the copy's path length and that the volume has the unpacked size plus 256 MiB free (`Not enough disk space for the mesh runtime: need <n> MB, free <m> MB` otherwise). It then reads the archive once, from start to end: it checks the layout, every local header, each member's CRC-32 and SHA-256 against `files`, the member set against `files` and the whole file's SHA-256 against `archive.sha256`, while writing the members into the work folder. Any mismatch (`Mesh archive changed: ...`, `Mesh archive malformed: <rule>`) removes the work folder before anything is published. The supervisor is copied as for a linked install, `mesh.json` is written last, the folder is renamed into place, and the unchanged single-link verification of the copy runs before launch. Unpacking fills the first half of the page loading bar (`step: "runtime"` while Verifying), and verification of the copy fills the second half. The host logs `[mesh] Unpacking runtime archive: <key>, <files> files, <bytes> bytes`, `[mesh] Private copy made: ..., from archive` and `[mesh] Archive unpacked and verified in <ms> ms`.
- **Later starts** reuse the verified copy without reading the archive; its verification fills the loading bar, sized by the bytes it hashes. A changed copy is rebuilt once from the archive.
- **Prerequisites.** The install holds no runtime files, so the prerequisite store of an archived mesh reads its check and install files from the private copy. It waits until the mesh run (the app's own, or a published page's) has verified that copy, then runs as for a loose install. A run that is stopped or retired before its copy is verified (a page reload or navigation, Stop) fails nothing: the store keeps waiting and takes the next run's copy. Only a run that is still current and cannot verify the copy (a changed archive, a full disk, a timeout) fails the prerequisite with `integrity`; the setup view then reports it, and restarting the app checks again. Closing the app cancels the wait.
- **Failures.** A refused archive, a full disk or a cancelled unpack (Stop, page retirement, watchdog or the 15-minute copy allowance) publishes nothing and leaves at most a work folder that a later start removes; the next start tries again. Source faults write no `.failed` marker, so a repaired reinstall with the same manifest works. A fresh copy that fails its verification is recorded as for a linked install.
- **Cost.** About the runtime's size twice on the device (the installed archive and the copy), the same as a hard-linked loose install with its copy. Measured with `packaged-mesh-tests --archive-benchmark <scratch> 8000 1073741824` (1.07 GB of incompressible data in 8,001 files, archive installed as hard links, local SSD, antivirus real-time scanning on, archive recently written so likely in the OS cache): the first start reached Ready in 21.4 s (unpack 18.5 s, then verification of the copy), and a later start in 2.5 s. A cold disk, a slower drive or heavier scanning will be slower; the bound is the 5-minute verification plus 15-minute copy allowance.

Contained supervisor creation and bootstrap run outside the short gateway/state lock. A reserved launch generation is checked again before a contained suspended process can resume; cancellation retires eligibility immediately. Connect, heartbeat and status remain available during slow launch. Stop may still wait for an outstanding OS create call to settle before it can verify cleanup, but a cancelled late creation cannot resume or revive Ready. The owned job stays alive until that work and its descendants are drained. Process creation and bootstrap still spend the Preparing allowance; neither Ready nor the preparation clock is deferred to worker startup.

Native measurements report live `verificationMs`/`preparationMs` until completion, plus `consumerMs`, `consumerAdmitted`, `frameMs` and measured OS `supervisorLaunchMs`. The first failure freezes these fields with `failurePhase` and `timeoutCause`; a pre-Ready failure therefore retains time already spent preparing, and Stop does not add cleanup time to that snapshot. Timeout causes are `verification`, `preparation`, `initial-consumer`, `active-consumer` and `frame`, in that priority if several expire together. Non-timeout failures have a null timeout cause. No diagnostic field includes the credential or runtime paths.

The five-minute bound has an evidence-backed margin: a complete available CPU tree (1,230,352,583 verified bytes including test worker/supervisor, 22,688 files) took 107,859 ms on its first copied-tree verification and 4,015 ms warm, with peak verifier working sets about 35/33 MB. The clock margin is about 2.7 times the first pass, without changing processor timeouts. This is native inventory I/O evidence, not processor import/kernel preparation, rights, tracker accuracy or release acceptance. OS-cache eviction was not controlled. The available author runtime also had extra/modified cache files relative to its author receipt: that receipt does not pass package readiness. Measurement used a separate exact snapshot including all current bytes, never repaired or weakened author receipt checks, and launched only the neutral test worker. No private runtime source or model data was published.

Third-party notices are ordinary files only; they add no packaged dialog, prompt, banner, console message or first-run step. This change adds no packaged UI. Only its local app receives the ephemeral handle; it is never saved. Missing/changed runtime, invalid output or bounded preparation/frame/consumer timeout becomes skeleton fallback. Stop permits cooperative EOF then forces only the owned job, verifies it empty, and also drains descendants after owner/supervisor loss. A package never follows subsequent preset edits; rebuild to adopt them. Panel-managed runs retain their existing panel-owned gateway.

Startup smoke alone uses a 10-second preparation allowance and 15-second heartbeat-driven overall wait, stopping immediately on terminal failure. The common policy fixture remains at one second, with injected-clock boundary and observed-progress tests; no worker prewarm is used. Three fresh-build runs with newly copied worker paths reached initial Ready in 610/125/188 ms (supervisor OS creation 31/47/46 ms). These are measured first-copy launch results, not controlled OS-cache eviction; the prior deliberately delayed 3.11-second Ready still has about threefold smoke margin. The enclosing native regression subprocess is bounded at 180 seconds to include race probes and owned cleanup.

Focused native checks (Windows): configure `native/packaged-mesh-tests` with `XRB_THIRD_PARTY`, build Release, then run `packaged-mesh-tests.exe <scratch-directory>`. The test-only `--launch-tests` mode runs the stalled-launch and exact-clock regressions alone. `--linked-tests` runs the hard-linked install regressions alone. Run `pnpm test:focus --exec -- <path-to-packaged-mesh-tests.exe> --joint-frame-tests` for just the recorded joint and thumb rest packet checks; the test runner owns cleanup of the copied executables after the harness exits. For the real SDK regression, set `XRB_TEST_PACKAGED_MESH` to the freshly built `packaged-mesh-tests.exe` and run `node --test packages/control-panel/test/packaged-mesh-sdk.fixture.ts`; its fixture-owned barrier outlasts the unchanged two-second connect window, then releases to Ready/geometry without reconnecting. A genuinely unresponsive gateway still times out after two seconds, and the SDK then keeps trying. Test control uses exact-byte pipe reads so a buffered control line cannot accidentally consume the processor allowance. Both the driver and native fixture verify cleanup on completion or owner loss. The launch, timing and SDK fixtures wait for their captured Windows process handles to signal before deleting the fixture tree; an empty job count alone can precede executable image release.

The real `native-package.fixture.ts` lane also stages the compiled fixture layer with host/CEF/provider bytes and exercises the lifecycle checks; it requires the rebuilt host output including its test targets.

## Hands component

`packages/control-panel/ui/features/hands/hands-postprocessing.js` exports `mountHandsPostprocessing(root, {load, save, retry, pollMs})` returning `refresh`, `reload` and `dispose`. Defaults use `GET/PUT /api/hands/postprocessing` and `POST /api/hands/postprocessing/retry`. The component owns its root queries, local drafts, serialized writes and status polling; `reload` is a programmatic recovery hook, not a routine UI button. `hands.js` mounts it once into `#hands-postprocessing-root` and calls `dispose` at page teardown. The component can be reparented without changing the surrounding page or source/adjustment drafts.

The selector offers None or installed plugins, retains missing saved identity and is hidden only when no plugin is installed. It renders at most eight declared settings as paired number/slider rows, dropdowns and switches. Valid finished edits, selection and section Reset to defaults save immediately without Save/Reload. Intermediate input stays local, including browser-held incomplete numeric text across status polls and unrelated save completions. Reset changes only the current plugin's declared settings, not its selection or other profile sections.

Controls remain editable during writes. Submitted values are snapshotted; newer completed intentions queue and are removed only when their own versions are saved. Completed settings for a previous plugin drain before the final queued None/other-plugin selection. Fresh profile/catalog revisions and field-wise conflict checks preserve unrelated edits; same-field/schema conflicts show the saved value and require explicit Retry or Use saved. Busy, validation and transport failures retain drafts rather than automatically looping.

Compatible active consumers update asynchronously. Applied requires matching run/plugin identity, saved revision and requested/applied configuration generation; saving or an older acknowledgement never proves application or drawing. Preparing shows available progress; delivery failure retains preferences and offers Retry bound to the current `{runId, revision}` without another profile write. Legacy consumers receive relaunch guidance. The supported owners are Hands sessions, panel desktop runs and verified hosted packages. Ordinary previews and published web visits remain excluded; only a package's exact selected published app receives its document-bound native capability. Navigation, polling and idle saves never start capture, installation or a sidecar.
