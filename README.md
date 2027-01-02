<h1 align="center">XR Build</h1>

<p align="center">
  three.js web apps on 3D displays with hand input.
</p>

<p align="center">
  <img alt="Windows x64" src="https://img.shields.io/badge/windows-x64-2638d2?style=flat-square">
  <img alt="Node 22+" src="https://img.shields.io/badge/node-%E2%89%A522-2638d2?style=flat-square">
  <img alt="pnpm 9" src="https://img.shields.io/badge/pnpm-9-2638d2?style=flat-square">
  <img alt="CEF 151" src="https://img.shields.io/badge/CEF-151-2638d2?style=flat-square">
</p>

<p align="center">
  <a href="#requirements">Requirements</a> ·
  <a href="#workspace">Workspace</a> ·
  <a href="#plugins">Plugins</a> ·
  <a href="#dependencies">Dependencies</a> ·
  <a href="#build">Build</a> ·
  <a href="#run">Run</a> ·
  <a href="#package">Package</a> ·
  <a href="#develop">Develop</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

## Requirements

Toolchain (dev machine):

- Windows 11 x64
- Node.js 22 or newer and pnpm 9: `corepack enable pnpm --install-directory "%APPDATA%\npm"` (no admin, survives
  Node updates; plain `corepack enable` needs an admin shell)
- Visual Studio 2022 Build Tools with the C++ workload (CMake ships with it, see [Build](#build))
- `gh`, authenticated, only for `pnpm preview:readme`

The panel's **Rebuild** action checks desktop prerequisites first and offers an explicit
[setup checklist with background progress](docs/desktop-setup.md). Browser-only use does not require the native
toolchain. Installation requires your consent and may show an administrator prompt; it never requests an automatic reboot.

**Settings → Apps (core) → Theme** offers System, Light and Dark, applied immediately and saved only in this browser. The **Dev shortcut** (or repository-development CLI) exposes **Design** in the app menu. Its [component library](packages/control-panel/ui/design-system/DESIGN-SYSTEM.md#appearance-and-the-component-library) at `/design` shows the tokens, every shared component and samples of the app's own views and modals, drawn from the same source the app runs, without installing anything; normal user launches do not show that menu entry. New UI is built from it ([build-ui](.delivery/skills/build-ui/SKILL.md)).

Every app's lower **Runtime** card is the same on Run, Publish and Build: **General** (display or Headset inputs, Fullscreen, Camera: Perspective when on, Orthographic when off), **Mouse**, **Hands**, **Debug** and **Render** (with an **Upscaler** section for its Resolution and Type, and an **FPS** section whose **Sync render with tracking** switch tries a lower page limit only while busy camera tracking stays below its **Tracking** rate, cutting by its **Rate step** and never below its **Render** rate; change the steppers live for the current desktop run without changing the saved choice; with the switch on at launch and a hand input selected, the host also starts page frames in step with a starved tracker's passes, and turning the switch on later changes only the limits) where they apply, in an order you can drag. Each switch says **On** or **Off** beside it unless it names its two sides. Switches and number steppers sit two or three to a settings column, on the App card too. The **Run presets** icon in the Runtime header applies or saves the current platform's values. A separate **App** card below Runtime holds the app's own settings, UI Kit and Controllers whichever Runtime tab you select; fold it to show them as tabs of their own. Headset apps set their **[controller bindings](docs/controller-mappings.md)** in **Display → Controller**, one controller at a time under its **Left** and **Right** tabs with the app's own actions, and save or choose them with the rest of the block through its one **Headset Run presets** menu, which always offers the shipped **Default**, **Left-handed mirror** and **Trigger only** presets. With **Headset** as the app's platform, **Display** chooses the inputs and **Pointer** the **Controller** switch, which draws a model of each controller, and which inputs draw a ray and a dot (**Ray pointer** and **Dot**, each a **Mode** of Hands and Controllers; a Headset Run preset chooses them with the bindings); Publish carries those values and the LEFT/RIGHT bindings into the published page. Changing published input settings requires **re-publishing**; no APK rebuild is needed solely for input settings. You can reorder the built-in Headset presets with your own without changing their bindings.

**Headset Run** plays a local app on a Meta Quest without Publish or package Build. Choose **Cable** or **WiFi**, and use **Dev server** for live edits or leave it off for the prepared build. The device badge shows **Refreshing**, **Connected**, **Asleep** for a cabled headset that reports sleep, or **Disconnected**. Play needs a confirmed cable connection, but with WiFi selected it can wait for a remembered Quest that is not answering. Set up Developer Mode and the panel's Android platform-tools, and allow USB debugging in the headset. Without **XR Build Dev**, Play opens **Meta Browser**: put on the headset and press **Enter** on the app page. An optional **Install** offer prepares XR Build Dev with the Headset Build toolchain after you accept the Meta Platform Technologies SDK License Agreement. With this PC's verified launcher installed, it tries automatic entry and falls back to Meta Browser if it cannot start. **Stop** ends this run without force-stopping Meta Browser or closing unrelated app tabs. Over either connection, Play attempts to wake a headset that reports sleep before opening the app. See [Local Headset Run](docs/development.md#local-headset-run).

Use **Plugins → AI** to manage separate **This PC** and **Cloudflare** key stores. The app's **AI** tab chooses the storage, provider, key and model. This PC keys are for local testing; eligible built apps and published pages use a configured relay. **Configure** and the AI gear reuse a separate settings tab without leaving Apps. See [AI in apps](packages/runtime/README.md#ai).

The **[Debug module](docs/debug.md)** composes live diagnostic cards (frame rate and lows, session, input cameras) into workspace presets; each app picks its layouts and has a separate enable switch. Reorder any preset row without changing the default or the order in which an app combines layouts. Debug's centered Start/Stop runs a hidden diagnostic scene with varied real rendering work, not the app selected on Apps, for real frame/renderer and machine graphs without input devices or user-project changes. Its UI loads current checked sources without application-component rebuilds; the sidebar has shared tabs and a saved resizable width.

The **[Calibration module](docs/calibration.md)** measures the transform between two depth cameras for hand providers, independently of Hands. It retains existing saved results and needs the optional calibration plugin and explicitly prepared native bridge for capture; opening the page starts no device.

The core runs without any device: the `desktop` display shows the page in a window and the `simulated`
or `replay` input stands in for hands. A 3D display, a hand tracker or a station platform comes from a
plugin, and each plugin lists the hardware and runtimes it needs.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Workspace

The core engine is the host, plugin ABI, SDK, ui-kit and control panel. Approved public projects/integrations live in the separate core-owned `embedded/` workspace; custom/private source stays in the selected user workspace. By default they share one **workspace** at `%USERPROFILE%\.xrbuild`, or the folder in `XRB_HOME`. `--projects=<path>` or `XRB_PROJECTS_HOME` can instead select a separate project repository while plugins, dependencies, package output, and runtime state remain in the integration workspace.

Authorized developers clone the independent private `.xrbuild` repository at `<checkout>/.xrbuild/`. Core ignores the whole folder, including its own `.git`; it is not a submodule or symlink. Ordinary users need neither private access nor Git LFS for the core. The separate public [`timurproko/xrbuild.dev`](https://github.com/timurproko/xrbuild.dev) repository receives only selected built app output for the site. Explicit repository-development commands or the **XR Build Dev** shortcut select the private workspace. See [migration and recovery](docs/workspace-split.md); detaching current files does not sanitize old Git history, and licensing/public release remain separate gates.

```text
<workspace>/
  projects/<section>/<name>/    projects: a folder with an app.json, in a section folder
  projects/unsorted/<name>/     projects in no section (and new ones)
  projects/archive/<name>/      archived projects
  plugins/<name>/               plugins: a native CMake project and/or a packager package; built files in bin/
  models/voice-assistant/       verified voice models and runtimes shared by apps
  xrb-panel.json                the panel's project list layout
  third_party/, builds/         pinned plugin dependencies (LFS in .xrbuild), build output (ignored)
```

A combined workspace or separate project repository keeps its own `package.json` and `pnpm-workspace.yaml`; neither is part of the core pnpm workspace. Projects may live in the private workspace or in a separately selected project repository, but are not duplicated between them.
Projects use `app.json`; older `xrb-project.json` files remain readable and are changed only by explicit migration.
Source, manifests and lock files are versioned by their owning repository. The private workspace tracks pinned `third_party/`
dependencies through its own Git LFS configuration, while ordinary user workspaces and core dependencies do not. `node_modules/`,
plugin `bin/`, builds, credentials and generated output stay ignored. A missing or empty user workspace opens normally, with no setup dialog
or automatic starter app. Confirming "New project" creates the missing workspace files and only the requested app from
[`templates/app`](templates/app); explicit settings/build actions create their needed user storage lazily. Apps depend on the standalone [`@app/runtime`](packages/runtime/README.md), including its React and UI entries.
New apps contain a portable local runtime dependency: no core checkout path, environment variable or Vite source alias.
Older workspace apps offer **Migrate app runtime**, with the exact changes recorded in the job log. Ambiguous API/schema changes are refused with file/line guidance; the legacy manifest is retained for existing readers rather than guessing filename rewrites. See [migration limits](packages/sdk/README.md#getting-the-sdk-into-an-app).

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Plugins

The core talks to providers for three roles, display, input and platform, and to packagers; it names no
device, tracker or platform. Built-in providers: display `desktop`; inputs `none`, `replay`, `simulated`.
Everything else is a plugin in the selected workspace's or product `embedded/` workspace's `plugins/`:

- **Native part:** a DLL built against the C ABI in
  [`native/plugin-sdk/include/xrb_plugin.h`](native/plugin-sdk/include/xrb_plugin.h). The panel configures
  each plugin's CMake project with `XRB_PLUGIN_SDK` (this repo's plugin SDK), `XRB_THIRD_PARTY` (the
  workspace's binaries), `XRB_CORE_THIRD_PARTY` (this repo's, e.g. nlohmann/json) and
  `XRB_PLUGIN_BIN_DIR` (the plugin's own `bin/`), where the plugin installs its files. The host gets each
  plugin's `bin/` with a `--plugin-dir=`.
- **Packager:** a package whose `package.json` names a module in `xrBuild.packager`, implementing the
  contract in [`packages/control-panel/src/packagers.ts`](packages/control-panel/src/packagers.ts).
- **Settings:** `--plugin.<name>.<key>=<value>`, or the project's `plugins.<name>` section.

Each app has one saved **Run platform** (Desktop, Browser or Headset) and, per platform, its own Run settings, kept by the
panel on this machine, not in the browser or in the app's files. Drag the platform tabs on **Run** and **Build** to arrange
and save each order separately. **Run**, **Build** and **Publish** start with exactly what
the page shows when pressed; later edits do not reach a job that waits, and a page that is out of date is asked to reload.
A missing screen, display, tracker or plugin refuses with its name. Nothing else is used in its place. Hand input is the
exception: where its tracker cannot run on the Run platform, Input does not list **Hands** and **Run** goes without it, saying
why in its log, and **Publish** with a tracker that only works on the desktop sends the page out with Hand off, saying why
too. The saved choice stays for a platform that runs it. The screen chosen for Run stays on this machine; no package, export
or published page contains it.

An app selects **Mouse**, **Keyboard** and **Hand** as input methods. **Hands** in the app menu edits workspace
presets containing the skeleton provider, position, size, drawing and Mesh settings; opening it starts no capture.
Every app's **Settings → Hands → Preset** chooses its launch/build snapshot from exactly the Hands menu's presets,
in the same order, without a separate Default entry. Unset or legacy Default references use the first listed preset without rewriting saved settings; with none, the editable base profile remains the fallback. A chosen preset that was deleted stays chosen as `(not available)`, and Run, Build and Publish refuse until another is picked. Named presets are shared across browsers. Panel-launched Launcher children inherit
its running preset; offline packages use their own embedded skeleton snapshot. See [Hands](docs/hands.md). When no choice exists, exactly one installed enabled real source is the initial default; otherwise choose
one explicitly. Synthetic/replay sources are testing choices, never automatic fallback. Existing provider input names
read as Hand, and the next settings Save writes the new form without dropping `plugins.<provider>` settings.
While an app runs, Hands tunes its adjustments, drawing and mesh live with temporary overrides and its preset control locked but still icon-only; Stop discards them without changing presets. Idle Hands still edits presets; provider changes require stopping acquisition.
A project still picks display/platform in `xrb-project.json`; launches resolve Hand to a concrete provider, and a package
freezes that provider in `app.json` next to the exe. Hosted Hand packages also freeze a selected post-processing layer's declared redistributable runtime and settings; the host owns its mesh supervisor offline, using package-relative paths. Browser previews and ordinary published web visits remain skeleton-only; a rebuilt hosted package can admit its exact selected published app to local mesh through a document-bound native bridge. See [provider contracts](docs/embedded-extensions.md#hand-skeleton-provider-declarations).

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Dependencies

Core native binaries live in the git-ignored `.cache/native-deps/` folder (downloads in its `.downloads/`).
`pnpm fetch-deps` fills it and checks every file against a pinned SHA-256. A checkout that still has fetched
entries in `third_party/` gets them moved there, without a new download, the first time `pnpm fetch-deps`,
`pnpm worktree add` or the panel runs. A CMake build folder you configured by hand keeps the old cached path:
delete its `CMakeCache.txt` or pass `-DXRB_THIRD_PARTY=` once. The core needs only three public downloads
([`tools/fetch-deps/sources.mjs`](tools/fetch-deps/sources.mjs), pinned in
[`tools/fetch-deps/deps.lock.json`](tools/fetch-deps/deps.lock.json)):

| Folder | What | Source |
|---|---|---|
| `cef/` | CEF 151 (Chromium 151) minimal, Windows x64 | cef-builds.spotifycdn.com |
| `nlohmann/` | nlohmann/json 3.12.0 | GitHub release |
| `ffmpeg/` | FFmpeg 9.1, LGPL shared build (DLLs, `ffmpeg.exe`, `ffprobe.exe`); the display host loads its DLLs on first video and ships them, with the two programs, beside itself, and its licence and source notice in its own `ffmpeg/` folder | BtbN FFmpeg-Builds GitHub release |

```text
pnpm fetch-deps
```

A workspace plugin lists its own binaries in `plugins/<plugin>/deps.json`, pinned in the `deps.lock.json`
next to it; they go into the workspace's `third_party/`. In this repository's private `.xrbuild/`, the pinned
files are committed in the private repository through Git LFS, so install Git LFS before cloning that repository to materialize them without those external
source checkouts. Other workspaces still fetch dependencies normally. A plugin's paths use variables (`${NAME}`); the
environment variable `XRB_<NAME>` overrides one, `XRB_GIT_ROOT` the common root (default `D:/Git`).

```text
pnpm fetch-deps --workspace
pnpm fetch-deps --workspace --plugins=<plugin>,<plugin>
pnpm fetch-deps:repo                         # refresh LFS-pinned .xrbuild files from external sources when available
```

Fetch only some sources (ids matched by prefix), or re-pin after a deliberate upgrade (and commit the lock):

```text
pnpm fetch-deps --only cef,nlohmann
pnpm fetch-deps --update-lock
```

Small open-source material that is not ours (models, licences, data) is committed instead, byte for byte as its
authors published it, in `third_party/<id>/` with a `vendored.json` manifest that pins the public upstream archive and
the licence. `pnpm vendored` is the only writer and checks it; builds copy it with its licence and a notice. Rules and
size limits: [Confidentiality](docs/confidentiality.md#vendored-material).

```text
pnpm vendored verify [--upstream]
pnpm vendored add <id> --archive <https url> --name <name> --home <https url> --version <v> --licence-id <SPDX> [--root <prefix/>] [--include <glob>]...
pnpm vendored update <id> --archive <https url> --version <v>
pnpm vendored remove <id>
```

JS dependencies (three.js, Vite, lucide, ...) come from the package registry through pnpm: `pnpm install`
here (`packages/*`, `tools/*`), and in the workspace (the panel runs it there when needed).
The core-owned `embedded/` package workspace stays separate. Root `setup:embedded`, `build:embedded` and `test:embedded`
scripts take an explicit writable `--workspace` and install/build/test fresh snapshots without changing product sources.
Root tests include that public lane; private packages are never enrolled. Bundled modules include consolidated
WebXR publisher in `embedded/plugins/publisher-webxr/`, the Azure publisher (off by default) in `embedded/plugins/publisher-azure/` and the authored hand provider/recording compatibility tools in
`embedded/plugins/input-hands/`, plus the explicitly configured launcher packager in `embedded/plugins/platform-headset/`.
Eight product project groups under `embedded/projects/` include the launcher, UI showcase, starter and archived diagnostics.
Their defaults are desktop/no input, without publication/signing/machine identity. Rebuild uses user cache; editing needs Copy to workspace.
Publisher has local and explicitly configured production destinations. Optional headset tools are explicitly provisioned, never globally discovered or automatically downloaded. A first headset Build creates a private per-app local-development signing identity automatically when none exists; complete identities are reused unchanged and partial/invalid identities still block. The existing build log gives its location and backup advice; no signing setup action or prompt is needed. Keep both identity files privately backed up: a lost key prevents installed-app updates. Import UI and store/release signing remain separate follow-ups.
User configuration, certificates, history, hand calibration/preferences and recordings stay in the selected workspace.
Hands has no generated preview or automatic source fallback; the optional native Synthetic source is an ordinary provider.
The core [Hands page](docs/hands.md) keeps recording playback and global settings; camera calibration is extracted separately.
The [Recorder](docs/recorded-input.md#managed-mixed-input) can replay a clip's mouse and hand tracks together into one authorized running app through the existing transport. Both share ordering and time, while each kind returns live input independently after cleanup. Keyboard/text replay remains deferred. Replay starts only through the Recorder's own requests: the Recordings viewer plays and trims a take in the panel and sends nothing into a running app.
Optional models/device runtimes are not shipped or implicitly downloaded/started.
`check:types` validates public production TypeScript with an exact pinned strict no-emit toolchain; `test` runs it first.
Private and embedded package workspaces stay independently installed and are not enrolled by this check.
`setup:services` explicitly activates isolated public service dependencies/builds; discovery never installs them.
All panel packagers receive checked runtime/app/selected-plugin snapshots. Bundled advanced run options bind actual
provider schemas, and reviewed cleanup only reclaims obsolete owned working generations, not published runtimes or user data.
`task:repos` supports owner routing and ignored tested-revision handoffs without staging/exporting/pushing source.
See [embedded extension contracts](docs/embedded-extensions.md) for commands, component references and remaining distribution acceptance.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Build

The control panel rebuilds `app-host.exe` and the workspace plugins itself when their sources differ
from what their builds were made from ("Rebuild host"; a plugin counts by the content of its sources, not by file times). The status bar never offers Rebuild, and Run, Build and Publish never ask for it: each prepares what it needs in its own job and shows the step in its own control (a failure opens the progress dialog). **Rebuild** in the app menu prepares only what is missing or outdated, with the same checks Run
uses, and its log names each step it skipped (`Host and plugins are current: skipped.`); with nothing changed it ends
in seconds. **More → Rebuild** prepares application components and compiles the host and
plugins from zero; a host build whose output equals the published runtime keeps that runtime. Both then rebuild every
workspace app whose core copies or build output are out of date, or whose build inputs changed, skipping current apps. An app's build counts as current by a fingerprint of its files, its manifest and the workspace package files, so saving a run setting never brings Rebuild back; the log names what changed. Component installs share
one package store per lock file and install offline once it is complete.

While the panel is idle (no app, Debug scene or Hands session running, no job you started, no Update or desktop setup), it also rebuilds out-of-date parts by itself, about two seconds after the last change to an app, core, plugin or component folder, and again at panel start and when a job or run ends. These jobs are named "Background: …" in Jobs and Logs, give way to user work, replace only core copies you have not edited, and skip the host build silently when its desktop tools are missing. Changed inputs supersede the old job and trigger a new check after changes settle. A real failure stays in Jobs and shows one dismissible toast with **Open logs** per distinct error until repaired; there is no **Build failed** item in the status bar. Set `XRB_BACKGROUND_REBUILD=off`, or `POST /api/background-rebuild` with `{ "enabled": false }`, to turn it off. By hand:

```text
cmake -S native/host -B native/host/build -G "Visual Studio 17 2022" -A x64
cmake --build native/host/build --config Release
```

No `cmake` on PATH? Use the one in VS Build Tools:
`Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe`.

A workspace plugin by hand (from the workspace, with `XRB_CORE` set to this repo), the same paths the panel
passes:

```text
cmake -S plugins/<p> -B plugins/<p>/build -G "Visual Studio 17 2022" -A x64 -DXRB_PLUGIN_SDK=%XRB_CORE%/native/plugin-sdk -DXRB_THIRD_PARTY=third_party -DXRB_CORE_THIRD_PARTY=%XRB_CORE%/.cache/native-deps -DXRB_PLUGIN_BIN_DIR=plugins/<p>/bin
cmake --build plugins/<p>/build --config Release
```

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Run

Starting a work session? See the [XR Build working-mode playbook](docs/working-mode.md).

### Start a dev environment

To run the control panel on an isolated copy of the private `.xrbuild/` workspace, with its projects, run from the
main checkout (a linked worktree gets a copy of its own):

```text
pnpm install --frozen-lockfile
pnpm panel:dev --open
```

The first launch creates a uniquely named copy in `~/.xrbuild-dev/<checkout-folder>-<hash>.g-<id>` and builds what it
lacks, which can take about ten minutes. A small receipt selects the current copy; later launches reuse it with its
settings. `--refresh` prepares and selects a new copy without moving the previous one. The panel opens on `http://127.0.0.1:5192`. If
that port is in use, the launcher stops nothing and exits; when the panel there already serves the same copy, use it.
Starting `packages/control-panel/src/server.ts` directly is not the same: it creates no copy and serves only the
workspace it is given, so an empty folder shows only the bundled apps. See
[Start a dev environment](docs/development.md#start-a-dev-environment) for the details and how to check that the
expected projects appear.

### Control panel and host

Start the control panel (no console window; a second start only opens the running panel):

```text
start.vbs
```

If core app dependencies are missing after a pull, the shortcut shows a Rebuild-style setup modal with live logs,
installs the pinned public dependencies with a frozen lock and lifecycle hooks disabled, then opens the requested panel
automatically. Errors stay visible with Retry and Copy log. Healthy starts skip installation; private/native setup is not
part of this repair. See [Shortcut startup](docs/shortcut-startup.md) for prerequisites, logs and recovery.

Or from a terminal (normal CLI diagnostics, without GUI bootstrap):

```text
pnpm panel
```

Those user-mode entry points resolve `XRB_HOME`, else `%USERPROFILE%\.xrbuild`. For private repository
development, `start-repo.vbs` or `pnpm panel:repo` explicitly selects the current checkout's `.xrbuild/`,
even when `XRB_HOME` points elsewhere. In a fresh linked worktree without its own private clone, these launches
instead provision an isolated snapshot of the main checkout's installed workspace automatically, defaulting to port
5192. **Preparing workspace (X/5)** includes copying installed content/runtimes and preparing missing application/native
runtime through the normal recipe before the panel opens. No source files or settings are written back; independent
fresh checkouts configure `XRB_DEV_SOURCE`.
See [isolated development](docs/development.md#development-panel-with-an-existing-workspace). No separate project checkout is needed for the repository's local apps. An optional `--projects=<path>` (or `XRB_PROJECTS_HOME`) selects another project root; without it, projects remain in the selected workspace. User mode defaults to `http://127.0.0.1:5180`; explicit workspace
launches, including repository mode, default to `http://127.0.0.1:5181`. The two panels can run together.
`XRB_PANEL_PORT` overrides the selected default for that invocation. If another checkout already owns that port,
the shortcut cleanly closes its idle panel before switching. A busy panel or another program requires **Stop and switch**;
**Keep it running** leaves it untouched. A panel that accepted quit but remains open after 30 seconds is closed after
rechecking its process. Terminal launches refuse a different core/workspace; use a different `XRB_PANEL_PORT` to keep both.

A lightweight check for new commits on either repository's remote default branch runs at panel start and every five minutes while idle. It never pulls, skips active jobs, and stays silent offline. When it finds new commits, the panel first reads the list **Update** opens, which fetches only `origin`'s default branch into its remote-tracking ref, and shows **Update** once that list is read, so a click opens it at once; a read that fails is retried quietly. **Update** is the only action on the right of the status bar and appears only when no progress label owns that slot. **More** keeps **Restart** and **Rebuild** (a full rebuild), both available whenever no other work blocks them. A panel restart shows **Restarting** through its handoff; a plain page reload shows **Reloading**. Explicit rebuilds and updates show **Rebuilding** or **Updating** with a spinner. In development mode, browser files that cannot be swapped as stylesheets make Restart necessary; see [development reload](docs/development.md#development-reload-of-the-panel-ui).

The panel lists the selected project root's projects while loading plugins and generated state from the integration workspace. It builds projects, runs them with their providers and live status, switches a 3D display between 2D
and 3D, shows the input provider's camera view and renders app icons.

**Update** freshly fetches `origin`'s default branch and brings both the running core checkout and the selected workspace
up to it: a fast-forward, or a move past local commits a merged pull request already carries. Current repositories succeed even with local work; safe non-overlapping source edits stay
in place. Workspace settings, untracked projects and deliberate deletions always stay local; skipped defaults are
reported for explicit adoption, while tracked project files you have not changed take incoming changes and ones you
edited are merged cleanly or held. A workspace on a live branch takes origin's default into that branch: it
fast-forwards, or gets a merge commit when the branch has commits of its own that no merged pull request carries, and uncommitted work stays. A conflicting
merge leaves the workspace untouched and names the files in Logs and the Update tooltip, which says whether to merge, to save or undo an unsaved line, or to resolve a local commit; the core refuses instead, a separate core included. After that move or a merge commit a separate core merges unsaved edits on other lines of a file; it refuses a same-line clash, an untracked file at an incoming path or a deleted file, naming the file, and an ordinary fast-forward keeps the checkout's own refusal. A file or folder that became a link is left as it is. When local commits were already squash-merged through a pull request (found with Git alone), Update moves the
branch to the merged commit, keeps your unsaved edits and leaves the old tip at a hidden backup ref named in Logs with
the undo command; commits outside any pull request are replayed on top or merged, and a same-line clash with an unsaved
edit holds the branch naming the file. A workspace with unsuitable
upstream tracking can return to origin's default branch when it has no uncommitted changes or commits outside that
branch. A branch whose local default has unmerged commits stays in place with a quiet notice; when the workspace cannot
update safely for another reason, the dialog explains why. The other checkout is still attempted, and any
failure shows both results.
The compact result has one short line per repository; full revisions and steps stay in View job.
Independent core setup/build continues if workspace source needs attention; only dependent work is deferred.
A workspace with only unpublished commits has nothing to pull and does not block Update. The panel prepares changed
public core dependencies, then rebuilds outdated native output. A completed check removes the offer for commits already
included locally, even before the next background check runs. When a successful Update needs new code loaded, the panel
restarts automatically when idle. **Restart now** explicitly stops a running app; **Later** leaves it running
and the panel restarts when it stops, even if you leave the page. A real failure still shows what to fix. See
[Update and recovery](docs/private-workspace.md#update-and-recovery),
including the initial manual core update needed when upgrading from the old workspace-only action.

Add the ordinary **XR Build** shortcut to the Start menu:

```text
tools/add-to-start.vbs
```

It opens user mode on 5180 and selects `XRB_HOME`, else `%USERPROFILE%\.xrbuild`. A missing or empty workspace shows
the normal setup screen; the shortcut does not create, move or delete either directory or stop an already-running
panel. The old `%USERPROFILE%\.xr-build` workspace is not migrated; set `XRB_HOME` to its path to keep using it.

Add a separate **XR Build Dev** shortcut for this checkout's independently cloned `.xrbuild/` workspace:

```text
tools/add-dev-to-start.vbs
```

It invokes `start-repo.vbs`, explicitly selects `<checkout>/.xrbuild/` and normally uses port 5181, so the ordinary
and development panels can run together. A port serving another core/workspace is switched using the
[clean-quit and confirmation rules](docs/shortcut-startup.md), never silently opened as the requested panel.
`XRB_PANEL_PORT` can override either port for that invocation.

Both shortcut installers store absolute checkout paths: install them from the stable primary checkout after
merging, not a disposable worktree, and rerun them after moving the repository. For worktree-specific development,
run that worktree's `start-repo.vbs` or `pnpm panel:repo` directly. The existing `--repo` and `--user` options on
`add-to-start.vbs` remain available when one shortcut name must be retargeted explicitly.

Run the host directly in a window, with no device (options are `--name=value` only):

```text
native/host/build/Release/app-host.exe --app-dir=<built app folder> --display=desktop --input=simulated
```

List the built-in providers and the plugins the host finds (plus the workspace's):

```text
native/host/build/Release/app-host.exe --list-plugins --plugin-dir=%USERPROFILE%\.xrbuild\plugins\<p>\bin
```

Common host options: `--url=`, `--app-dir=`, `--display=`, `--input=`, `--platform=`, `--plugin-dir=`,
`--plugin.<name>.<key>=<value>`, `--view=2d`, `--camera-projection=perspective|orthographic`, `--record-hands=`, `--camera-view=on`, `--exit-after=`, `--icon=`,
`--status=stdout`. Without a role option the host reads `--config=<file>` (the panel passes the project's
providers and plugin settings), else `<exe>\app.json` (a package has one), else it starts with the
desktop display and no input. Stop a running host with `taskkill /PID <pid>` (never `/F`: it skips the
providers' cleanup, and a 3D display may stay in 3D).

Logs: the workspace's `logs\apps\<app id>` when the panel runs the host (`host.log`) and `logs\panel` for the panel. New Windows packages use `%LOCALAPPDATA%\Apps\<package ID>\logs`, or `%LOCALAPPDATA%\..\LocalLow\<domain>\<package ID>\logs` when Domain is set in Other, the first Runtime tab for Desktop and Station, which Run presets save; the folder button inside Domain opens that folder, or the nearest one above it until the package has first started. A bare host uses `%LOCALAPPDATA%\Apps\Host\logs`. Existing packages retain their frozen layout. On first start, a new package [backs up existing files](docs/development.md#windows-package-storage) inside its selected folder if it lacks that package's complete ownership marker.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Package

Build a package from the panel (Build package). On every platform with a choice (Desktop, Station and Headset), the Build dropdown offers **Embedded** (the default) and **Published**. The panel saves the choice per app and platform. Embedded packages carry the built app; Published packages open the selected published HTTPS address and require publication first. Headset's embedded package serves its app on localhost to Meta's immersive browser; rebuild and reinstall it to apply settings. Published Headset packages pick up changes when the app is re-published. Successful immersive entry is not guaranteed by the package or local development launcher. Private Station packaging needs its corresponding workspace plugin update.

Hand mesh packages are CPU-only through a generic plugin-declared policy. Final hosted artifacts are read back against their closure's installed paths and SHA-256 before publication; native startup verifies the runtime asynchronously under a separate finite allowance before processor preparation. A non-CPU preset disables **Build** with CPU/other-preset guidance, without changing its Hands status pill, Run or Publish. Correction is omitted with an explicit build-report warning, not a refusal. Both Embed modes carry the same tracker/CPU mesh closure. Online mesh runs only for the package's exact frozen published HTTPS app in its owning top frame, through a document-bound native bridge; navigation, foreign frames/routes and replay cannot inherit it. Online mesh Build checks HTTP redirects and refuses a different final address with publication guidance. Published app content still needs network; unavailable or refused mesh leaves skeleton input running, including after redirects and SPA route/fragment changes. See [delivery prerequisites](docs/delivery-prerequisites.md).

Every package runs **resolve → stage → verify → target**: only the
selected app/runtime/plugin closure enters a fresh neutral tree, and missing dependencies, author paths or non-app
build-tool leaks stop delivery before output. App branding is blocking too; the real built Launcher passes with zero branding warnings and its authored scripts unchanged. Plugins declare runtime libraries, models and configuration in a
[version 2 payload manifest](docs/embedded-extensions.md#desktop-package-content-boundary); older inventories warn.
Pinned third-party files can declare [exact reviewed upstream-path exceptions](docs/vendor-path-reviews.md), shared by Build and native-source Export; author paths, credentials and prohibited branding remain blocking.
Desktop uses the built-in portable Windows packager;
other targets use the packager of the project's platform plugin. [Platform targets](docs/packager-setup.md#pipeline-target-contract) receive only verified read-only trees and one output folder; a target may request the same staged source as Export. The Headset target carries that source archive and, when Embedded is selected, the verified built app in its APK, using an explicitly provisioned toolchain and existing identity through its reviewed tool operation. A host package holds the built app,
the host (`app-host.exe`, renamed `<package ID>.exe` in Desktop and Station packages), the selected plugins (from their `bin/`) and `app.json` with the providers and settings
it starts with. Extract a Desktop package and run `<package ID>.exe` (for example `Demo App.exe`). A declared optional [user-supplied prerequisite](docs/user-prerequisites.md) uses the same local setup in Desktop and supported station-style packages, in both Embed modes. Its centred dialog has an opaque full-window background while the app/input keep running; compatible data is validated and reused across apps for that Windows user. It requires a reviewed current host build and target; native source export does not carry it yet (destination provenance is separate work). Packages land in a version folder of their channel, such as `builds/desktop/0.1.1/` or `builds/station/0.1.1/`, so versions that share a file name sit side by side; packages built earlier straight into `builds/<channel>/` stay where they are and are still listed, counted and deletable. The Build-card folder action opens the selected channel.

The project header's **gear → Export ZIP…** creates a [source ZIP](docs/source-export.md) in `builds/source/` and opens that folder after a successful job. It includes the app's frozen dependency closure, vendored neutral runtime and root launchers named after the app (`<App name>.cmd`/`<App name>.sh`). The ZIP is named `<App name>-<generation>.zip`, so exports never replace each other. Native input/display exports also include their checked runtime payloads under neutral filenames; any remaining build-tool marker blocks the ZIP, including markers inside binaries. While the job runs its progress dialog is titled **Exporting**, and the status bar shows **Exporting...** with a spinner until it ends, also after the dialog is closed. **Open JSON** remains in the same menu.

Render an app's icon (`icon.png` in the app's folder) with the app itself:

```text
node packages/app-icon/src/cli.ts render --app <built app folder> --out <app folder>/icon.png
```

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Develop

Layout:

| Path | What |
|---|---|
| `native/host` | `app-host.exe`: CEF off-screen browser → frame on the display; providers for display, input and platform; host channel WebSocket to the page |
| `native/plugin-sdk` | `xrb_plugin.h`: the C ABI between the host and its plugins |
| [`packages/runtime`](packages/runtime/README.md) | `@app/runtime`: standalone stereo rig, hand input, React bindings and 3D controls |
| [`packages/react`](packages/react/README.md) | Deprecated core React alias; React 19 / Fiber 9 through the runtime; [apps run and export reusable components](docs/app-components.md) |
| [`packages/ui-kit`](packages/ui-kit/README.md) | imperative and optional React 3D controls; UI Kit runs as a library app and Launcher consumes its exports |
| `packages/app-icon` | `@xr-build/app-icon`: default app icon, `.ico`, rendering an app's own icon |
| `packages/control-panel` | `@xr-build/control-panel`: the control panel (Node server + browser UI) |
| `packages/desktop-package` | `@xr-build/desktop-package`: built-in portable Windows package |
| `templates/` | the new workspace and the new app the panel creates |
| `tools/` | `fetch-deps`, `name-guard`, `worktree`, `pr-automation`, `preview-readme`, `pc-checks`, Start-menu installers |
| `.github/` | CI, nightly triage, the shared delivery caller |
| `openspec/` | the plan: specs and changes |
| `.xrbuild/` | ignored independent private workspace clone; owns projects, plugins and LFS assets separately from core |

Tests:

```text
native/host/build/Release/host-tests.exe
pnpm test
pnpm test:focus -- <test files>
pnpm native:check --source=native/host --test=host-tests.exe
```

Use pnpm test:focus or pnpm native:check; they consume DELIVERY_SCRATCH, otherwise the documented per-run fallback, and clean output unless --keep is requested.

For a check on the PC with the display, hand tracker or cameras, open **Debug → Tests**. Choose the app and a step (or the full comparison), then press Play. Raw captures stay on the PC; Results can copy the ZIP of shareable run files or each listed file separately. See [PC checks](docs/pc-checks.md).

Keep core paths and files neutral: no vendor, product, client or person names outside `.xrbuild/` (the rule in
[docs/confidentiality.md](docs/confidentiality.md)). The entire private `.xrbuild/` subtree is exempt, including
project samples, plugins and pinned LFS binaries; exclude it from any future public export. `pnpm check:names`
enforces the core boundary. The banned names exist
only as hashes (`tools/name-guard/banned.sha256`), never as a plain list. `pnpm names add <name>` bans one more
(`--exact` for a name whose lower-case form is an ordinary word); commit the changed hash file. Commits name
people only by GitHub no-reply addresses ([Commit addresses](docs/confidentiality.md#commit-addresses)). Installing
dependencies enables the pre-commit name check and the pre-push address check; to enable them by hand:

```text
pnpm hooks
```

Preview the README as GitHub renders it, in your browser (needs `gh`):

```text
pnpm preview:readme
```

### Changes and pull requests

Each task works in its own checkout under `.worktrees/`. The helper creates it on a new branch from
`origin/main`, links only the fetched core `.cache/native-deps/` entries into it and installs its dependencies. For
private integration work, provision an independent `.xrbuild/` clone in that checkout; never junction the primary
workspace into it. To preview this worktree's core with an existing workspace's installed plugins, native assets,
hand-processing runtimes and projects, use the [isolated development launcher](docs/development.md#development-panel-with-an-existing-workspace):
`XRB_PANEL_PORT=5192 node tools/dev-panel/dev-panel.mjs --open` (automatic main-workspace source in linked worktrees;
`--from` or `XRB_DEV_SOURCE` selects a source elsewhere).
It reuses a local snapshot with separate settings; `--refresh` explicitly adopts source changes and keeps one backup until the next successful start.
Sandboxes of removed checkouts are cleaned up automatically after the panel is ready; `pnpm panel:dev:clean` removes them on demand.
It never updates the original workspace or switches another running panel. Private source, plugin builds, app output and packages stay local to the task.

```text
pnpm worktree add fix/hand-jitter      # .worktrees/hand-jitter on a new branch from origin/main
pnpm worktree enter fix/hand-jitter    # the same, or re-enter it and repair a failed install
```

How a change is delivered is defined by the shared workflow of `timurproko/MyWorkflows`;
`.github/workflows/delivery.yml` only forwards events to it. A ready PR's first run keeps the quick repository checks
(names, types, temporary-folder usage, file size, module boundaries, vendored packages and OpenSpec) and selects
Node, Embedded and control-panel tests by what the change reaches. It **does not build or test the native host**,
even when host code changes. A skipped host check is not a successful native build.
The **Public build targets and leak gates** Windows job runs on first PR runs, including drafts and docs-only changes.
It builds Desktop and Source ZIPs for the canonical template and an embedded app, using declared
fixture-native payloads, and rebuilds extracted source exports with frozen dependencies. It starts no host or device;
it is not a real native build. It also checks the reviewed prerequisite producer pin, so a native host change that
does not move the pin fails before merge. The control-panel browser tests run in planned groups on ready PRs, not on drafts; the nightly run plans every test.
On an eligible failed PR run, **Re-run all jobs** retries only the reported failed control-panel files against current `main` without pushing to the PR.
Gate diagnostics are uploaded on failure. See [public build gates](docs/ci-build-gates.md) for coverage, how to retry and timing.
Pull requests and pushes to `main` omit the several-minute host lane. The full Windows host build and native tests run in the scheduled
nightly CI for `main` and in a full manual dispatch of CI; to check a sensitive native change before merging, dispatch `ci-lanes.yml` with lane `native` for its ref (it publishes no required check). A ready PR that adds an unarchived OpenSpec change is held by the shared CI plan until the delivery bot archives it; `CI required` fails in the meantime. A qualifying green run of the same tree lets a merge push skip all jobs. A checks-only push runs Name guard. The CI plan and required check come from MyWorkflows and are configured by `.delivery/ci.json`. See [CI build gates](docs/ci-build-gates.md#holds-skips-and-manual-lanes). The scheduled run is the full regression: every job, including the host lane and the control-panel groups. A nightly failure opens a draft `fix/nightly-<date>` PR labelled `nightly-failure` whose body links the run and names the failed jobs; its triage comment holds the failing tests, the last 40 log lines of each failing job, the merges since the last green night and a bisect of up to five failing test files that names the first failing merge. It cannot retroactively block an earlier merge. See [nightly regression triage](docs/ci-build-gates.md#nightly-regression-and-triage).

The `main` ruleset and the Actions event policy are declared in `protection/repositories.json` of
`timurproko/MyWorkflows` and installed with `delivery protect --repo timurproko/xrbuild --apply`.

**Repo bot.** Install a repository-scoped GitHub App with Contents and Pull requests (read/write), Metadata (read),
and only additional read permissions required by enabled probes; no webhook is needed. Its id is
the Actions variable `DELIVERY_BOT_APP_ID` and a private key the secret `DELIVERY_BOT_PRIVATE_KEY`; every repository uses
these two names. To rotate the key, generate a new one on the App's page, replace the secret, and delete the old key.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/separator-dark.svg"><img src="docs/assets/readme/separator.svg" alt="" width="280"></picture></p>

## Troubleshooting

- **No projects in the panel** — check `--projects` or `XRB_PROJECTS_HOME`; without either, projects come from the selected `XRB_HOME`/repository workspace. Both resolved roots are shown in the top bar.
- **An older app build stops with "XRB_CORE is not set"** — build it from the panel, or explicitly use **Migrate app runtime** and then `pnpm install` to remove the legacy source aliases.
- **`fetch-deps`: source not found** — a plugin's local source is missing or elsewhere; set its `XRB_*` path.
- **`fetch-deps`: SHA-256 mismatch** — the local source is on a different version than the lock.
  Check out the pinned version, or re-pin with `--update-lock` if the upgrade is intended.
- **A provider is missing in the panel or `--list-plugins`** — Rebuild host; `--list-plugins` also
  reports plugin DLLs it rejected and why.
- **Display stays in 3D after a crash** — a host was killed with `/F`; start and close a host
  cleanly once.
- **Only one host at a time** — a second host exits; close the first one.

<br>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/waves-dark.svg"><img src="docs/assets/readme/waves.svg" alt="" width="100%"></picture>
</p>
