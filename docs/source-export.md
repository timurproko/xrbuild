# Source export

Select an app, then choose **gear → Export…** at the right of its workflow header. Export runs as a background job with resolve, stage, verify and target logs. On success the panel opens `builds/source/` in the integration workspace. Each ZIP is named after the app, `<App name>-<generation>.zip`: the app name is its package title (the Desktop package's **Title**), else the app's name, made safe by the same rule that names the Desktop package's ZIP and narrowed to portable file names (letters, digits, spaces and `_ @ . + -`; other characters become `-`). The generation suffix is unique, so older exports are never replaced. The ZIP has no top-level folder. **Open JSON** keeps the existing manifest action.

Extract the entire ZIP into a writable folder. Install Node.js 22+ and Corepack, then run `<App name>.cmd` on Windows or `sh "<App name>.sh"` on macOS/Linux (for example `Orbit Demo.cmd`). Both call the shared helper `start.mjs` and quote their paths, so names with spaces work. The scripts use the exported exact pnpm 9 version and frozen lockfile, with dependency lifecycle hooks disabled. The first installation requires registry access. Authored dev/build scripts still run: review untrusted app source before starting it.

Browser mode opens the app's development server. A Windows app requiring native input, display or platform automatically builds its web output and runs `native/app-host.exe` with its frozen `config.json`. `"<App name>.cmd" --browser` explicitly chooses a browser-only preview; `--native` explicitly chooses an included native runtime. The shell launcher is browser-only. No panel, core checkout, native compiler or device SDK is needed on the receiving machine.

Native Hand prerequisites use the same [delivery graph](delivery-prerequisites.md) as embedded packages, independent of the app's package Embed setting. Enabled correction does not block export: it is omitted and the build report explicitly states that the packaged app runs without it. Non-CPU mesh choices are refused without projecting settings. Offline native built-app launch without a source rebuild remains a separate consumer delivery; a first source install is not offline.

## Portable boundary

The ZIP root contains the app source, the generated launchers (`<App name>.cmd`, `<App name>.sh`, `start.mjs`) and README, `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml`. The app's original README is retained as `README.app.md`. Canonical local runtime/package dependencies live under `vendor/`; original nested source paths are retained and nested selected packages keep their installation scope. Package and lock metadata are updated together without changing authored JavaScript/TypeScript. Only the selected importers and their pinned registry closure remain in the lock. Hand delivery policy/profile metadata is frozen in the staged HTML, not in author source. Native files, when required, live in `native/`, with selected providers in `native/plugins/`.

Export requires a current pnpm 9 lockfile, an exact pnpm 9 `packageManager`, a local neutral `@app/runtime` dependency, and package `dev`/`build` scripts. Workspace links and local file packages must remain inside the owning project workspace. Legacy core-dependent apps should first use **Migrate app runtime**, then refresh their dependency lock. Custom package-manager hooks/configuration, patches, catalogs, overrides and non-registry remote dependency protocols are refused rather than guessed.

Dot-prefixed source folders are payload, not an exclusion: required entries and their sibling assets under `.hidden/`, `.compiled/` or other ordinary dot folders are delivered. Selected dependencies also retain their `dist/` and `build/` payloads, so an export matching both `src/index.js` and `dist/index.js` can install/build normally. The app's declared output folder is excluded because its own build regenerates it. Git/private-workspace internals, installed `node_modules`, known caches, recordings, logs and environment/key/credential files remain excluded.

One explicit copy plan defines both staging destinations and the paths used for entry completeness; materialization applies no additional dot-file or metadata filter. App/local dependency exports (including conditional/array targets), imports, main, module, bin, types/typings, type-version mappings and browser entries are audited against their original concrete targets and these planned paths before staging. They are checked again against the actual materialized declaration before verification. Required entries into a genuinely excluded location fail with package, field and target diagnostics. The ZIP writer archives the entire verified directory, including Windows Hidden-attribute files, without a second shell wildcard/hidden-file exclusion.

Any missing or excluded concrete entry blocks the export and names the package, manifest field and target. Forms whose completeness cannot be established are refused explicitly, including non-local imports/aliases, wildcard main/module/bin/type entries, repeated/oversized patterns, implicit bin directories, linked or unreadable target trees, and patterns spanning installed dependency trees or enumeration limits. Use explicit portable source entries or narrower provable patterns. The exporter does not guess a compiler, run dependency build hooks, or call a partly complete tree verified.

Normal pnpm `file:` installations may hard-link source-package files into their own virtual-store mirrors. Source export accepts these read-only inputs only when device/inode identity and the OS link count account for **every** alias through regular, owned `node_modules/.pnpm/<local-package>/node_modules/<name>/` files. It never follows installation symlinks or accepts an additional/unaccounted source or external hardlink. Exported copies are independent, single-link files. Other inventory/package consumers retain their strict no-hardlink policy.

Test folders (`test/`, `tests/`, `__tests__/`), `*.test.*` and `*.spec.*` files and bundled dependencies' READMEs are left out: they are not needed to run or rebuild the app. Credential-named material is excluded, and a declared entry into it fails rather than being falsely verified. Symbolic or unaccounted hardlinks, missing/stale locks, unresolved native imports, author-machine paths and build-tool markers fail export with the affected path. Source branding has **no host/ABI exception**: renaming a host or DLL does not sanitize its strings or PE imports/exports. The host and providers are built with neutral `app_` names only (no legacy fallback), so current builds pass; a binary still carrying the old names must be rebuilt, otherwise the export intentionally writes no ZIP. No binary string replacement or redistribution-consent bypass is performed. Existing packages/author sources are untouched on failure.

## Reusable staged-source API

Platform targets can consume source independently of the ZIP target:

```ts
import { prepareSourceDelivery, type StagedSourceTree } from '../src/source-staging.ts';

const source: Readonly<StagedSourceTree> = await prepareSourceDelivery({
  sourceDir, dependencyRoot, native, handPolicy, handProfile, log,
}, freshSourceFolder);
```

`sourceDir` is the selected effective app source, and `dependencyRoot` is its owning workspace (the effective `workingRoot` for a managed embedded project). `native` is optional, resolved `PackagerBuildOptions`; browser exports omit it. The producer stages exclusively into a fresh destination and runs completeness plus strict source leak verification. It returns only frozen `{ root, name, files, fingerprint }` (`name` is the app's file name, from the optional `title` option or else app.json's name), never author/core paths or resolve options. `files` maps staged relative filenames to SHA-256 hashes; `fingerprint` binds both file membership and contents.

Treat this tree as a **second read-only target input**, alongside the normal built-app tree. Author source must never be forwarded to a target. Include both roots in the target's access boundary and verify both fingerprints after execution. `archiveSourceDelivery(tree, out, workDir, log)` in `source-export.ts` is the format-only ZIP consumer; `exportSource(...)` composes producer and ZIP target. The producer starts no app/server and runs no app/install commands.

## Focused checks

- `node --test packages/control-panel/test/source-export.test.ts` includes direct/wildcard hidden entries through ZIP extraction, frozen installation and a successful relocated build, plus compiled and nested dot-folder dependencies.
- `node --test packages/control-panel/test/source-payload.test.ts packages/control-panel/test/source-inputs.test.ts` covers the shared copy plan, exclusions and closed-link auditing.
- `node --test packages/control-panel/test/source-export-ui-browser.test.ts` (set `XRB_TEST_BROWSER` to Chrome for the browser case)
- `XRB_TEST_SOURCE_INSTALL=1 node --test --test-name-pattern='canonical new app' packages/control-panel/test/source-export.test.ts` installs and builds the canonical author app first (including real pnpm hardlinks), then exports it and exercises a frozen installation/build in a relocated folder on Windows. It also refuses an additional, unaccounted hardlink. The fixture pins Rollup to the version in the repository's committed Vite graph, rather than depending on an unlocked registry-latest transitive release.
- Configure/build `native/source-export-tests` with Visual Studio CMake, then run `source-export-tests.exe <build>/Release/plugins` for real DLL discovery/query/create with neutral names (former `xrb_` files and exports are not loaded), without CEF or devices.

Use `XRB_TEST_ROOT` for disposable test output. Author fixtures have explicit pnpm workspace boundaries, initialize their own locks with dependency scripts disabled, and discard inherited npm/pnpm workspace settings; exported clients still install frozen. The integration checks also exercise `CI=true` inside an ambient workspace. These checks start no native app or device; browser/server fixtures close their own processes.
