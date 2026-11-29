# Design

## Goal

Every way an app leaves the workspace (a desktop package, a station package, a headset app, a source export) goes through one pipeline. The pipeline is the only code that decides what an app needs and what may ship, so continued work on the build tool cannot leak its own code into delivered output.

## Stages

```text
resolve ──> stage ──> verify ──> target ──> output
 closure     neutral    gates      format     folder / zip / installer
             tree
```

1. **Resolve** computes the app closure: the app (built output, or its source for a source target), the resolved providers for every role including the concrete Hand provider, and later the selected post-processing layers. Each closure member contributes only what its payload manifest declares.
2. **Stage** copies the closure into a fresh tree with a fixed neutral layout (`app/`, `runtime/`, `plugins/<name>/`, `config.json`). It starts empty and only adds declared files: an allowlist, never an exclusion list.
3. **Verify** runs two gates on the staged tree before any target sees it:
   - completeness: every declared payload file exists and every plugin library's imports resolve inside its own folder or the runtime folder;
   - leak: no file outside the closure, no absolute author path, and no build-tool marker in names, text, source maps or binary strings, except an explicit, reviewed list of host binaries while the host is still branded (see Open questions). In this PR only, app-file branding under `app/` is warning-only so current SDK apps, including Launcher, remain deliverable. Each warning names the staged path and reason in the job output. Completeness, author paths, undeclared files, non-app build-tool markers and every other non-app leak check remain blocking. Roadmap step 2 (`neutral-app-runtime`, PR #79) must remove this compatibility window and restore blocking app-branding checks when apps migrate.
4. **Target** formats the verified tree. A target receives a read-only tree and an output folder; it cannot add files from the workspace. The existing packager contract (`name`, `target`, `validate`, `build`, optional setup hooks) becomes the target contract.

## Plugin payload manifest

One file beside a plugin's built binaries replaces the runtime list and the CMake include file:

```json
{
  "version": 2,
  "files": [
    { "from": "bin", "include": ["*.dll", "tracker.json"] },
    { "from": "dependency:tracker-runtime", "include": ["**/*"], "to": "." }
  ]
}
```

`from` is the plugin's own folder or a dependency the plugin pins in its dependency lock, never an absolute path; the pipeline resolves dependency ids against the workspace's third-party folder. A plugin without a version 2 manifest is read through its version 1 runtime list or its include file once, with a build warning. The plugin's own fallback to a compiled-in dependency path stays a development convenience and is never relied on by a package: verify catches its absence because the files are declared and checked.

## Roadmap

Each step is its own pull request with its own OpenSpec change, delivered in this order.

| # | Pull request | Delivers |
|---|---|---|
| 1 | **Build pipeline** (this change) | Stages, payload manifest, completeness and leak gates; desktop packager as first target; hand provider runtimes ship complete. |
| 2 | **Neutral app runtime** (PR #79) | Removes this PR's app-branding warning-only window and restores blocking app-branding checks. The SDK, React bindings and UI kit become a neutral standalone package (`@app/runtime`, exports such as `mountApp`, `useRuntime`, `useFrame`) that core also consumes; a neutral project file and Vite config without the core path variable; old names kept as deprecated aliases inside core only; template, embedded and workspace apps migrated. |
| 3 | **Source target and gear menu** | A `source` target that stages the app source, the vendored runtime package, a lockfile, the native runtime of target 1 and root `start.cmd` / `start.sh`, written as a zip. The project header's `{}` icon becomes a gear menu with Export and Open JSON. |
| 4 | **Post-processing in packages** | The selected hand-mesh runtime and its supervisor become closure members with payload manifests; the packaged host starts them. Replaces the rule that keeps packages skeleton-only. |
| 5 | **Station and headset targets** | The station packager and the headset launcher packager run as pipeline targets. A headset target can embed the app's source into its package from the same staged tree as the source target. |
| 6 | **CI delivery gate** | CI runs every public target on the template app and an embedded project and fails on any gate finding. |

**Later, out of scope here:** a repository target, likely a plugin, that commits the same staged source tree to an app's own Git repository, so that repository only ever receives the app and its dependencies. The target contract keeps this possible: a target may write its output into an existing folder it owns, such as a repository checkout, instead of a new zip.

PR 2 must land before PR 3, because a source export is only clean when app code no longer names the build tool. PR 4 and PR 5 depend only on PR 1.

## Decisions

- **Allowlist plus gate.** Exclusion lists rot as the tool grows; an allowlist with a fail-closed scan does not. The explicitly approved app-branding-only warning window above ends in roadmap step 2; it is not an author-path or native-payload exemption.
- **Targets never read the workspace.** Every target consumes the verified tree, so a new target cannot bypass the gates.
- **Source export bundles the native runtime as binaries.** The client runs the app in a browser with the start script, and with the bundled host for hands and 3D displays; host source is not exported.
- **One staged source tree, many consumers.** The source export, a headset app that embeds its source and a later repository target all consume the same staged source tree, so they cannot drift apart.
- **No vendor names.** Targets are named by role (`desktop`, `station`, `headset`, `source`).

## Open questions

- The host executable, its plugin entry points and plugin file names carry the build tool's prefix. PR 3 either renames them for staged output (with the host accepting both names) or keeps a reviewed binary exception in the leak gate. Decided in PR 3's plan.
- Licensed models a plugin needs at runtime may not be redistributable. Their payload entries carry a flag, and targets that leave the author's control refuse them unless the author confirms.
