# Optional packager setup

A workspace packager can offer a guided toolchain installation without adding platform-specific commands to the public core. The packager module already exports `name`, `target`, `identityFields`, `validate` and `build`. Add **both** optional hooks when the platform needs tools that are not already installed:

```ts
async setupStatus() {
  // Read-only: do not download tools, accept terms, create keys, or change the project.
  return { state: 'setup-required', reason: 'Install the package toolchain', termsUrl: 'https://example.test/terms' };
  // Or { state: 'ready' }, or { state: 'unavailable', reason: '...' }.
},
async setup({ log, acceptTerms }) {
  // Install missing dependencies idempotently, logging progress with log('...').
  // If external terms are required, refuse when acceptTerms is false.
}
```

A packager may also return `steps`: an ordered checklist of `{id, label, state: 'ready'|'missing'|'blocked', detail?, installable?, termsUrl?}`. Setup then opens a checklist dialog instead of one job; an installable missing step shows Install, enabled once its license checkbox is ticked, and calls `setup({log, acceptTerms, step, signal})` for that step only. Honour `signal` so Cancel stops the step's processes. The Headset plugin uses this to install a pinned JDK, Android SDK, Gradle and its packaging library into `config/plugins/platform-headset/`.

The panel checks status for the selected project and packager; only `ready` enables **Build package**. `setup-required` replaces it with **Setup**. The separate `/api/projects/<id>/package-setup` action runs setup as a background job. After setup, the server checks status again and marks the job successful only if tools are ready. The dialog then closes; the developer starts **Build package** with a separate click. Failed jobs retain logs and allow retry. A packager without these hooks is unchanged.

Keep status fast, read-only and accurate after restart. Setup should resume safely after interrupted downloads, avoid touching existing signing keys, never print secrets to job logs or errors, and use the user's explicit acknowledgement before agreeing to external terms. A direct package-build request is also gated by the current status. Publishing a site and building its installed launcher remain independent operations. The private workspace packager owns the actual installer, signing and device validation.

## Pipeline target contract

New platform packagers declare `needs: { built: true }`; add `source: true` only when the package embeds source. Keep the existing `name`, `target` (`host` or `webxr`), identity fields, validation and setup hooks. `needs` selects the new build signature; it does not change the app's execution target or platform identity.

```ts
import type { TargetBuildOptions } from '../src/packagers.ts';

const needs = { built: true, source: true } as const;
async function build({ built, source, project, out, log }: TargetBuildOptions) {
  // built and source each have only {root, files, fingerprint}.
  // Read/copy exactly the inventoried files; write generations and final output under out.
  // Portable identity/configuration is in project, not in author manifest paths.
  // Return {file, sizeBytes}; preserve existing versions and foreign output.
}
```

Every packager receives `project.embed` (boolean, default true) and, when Embed is off, the selected publisher's canonical `project.launchUrl`. The panel refuses an online build before starting a job unless that route is currently published. Legacy targets receive the same fields at the top level. Hosted staged `config.json` also carries `url` for online packages; host-based targets must omit `app/` in that mode. Package settings persist as `plugins.<platform>.embed: "false"`; checked/default removes that key without changing identity.

The panel resolves plugin payload manifests before entering the target. `built` uses the neutral pipeline layout: `app/`, optional `runtime/` and `plugins/<name>/`, `config.json`, and optional `app-icon.png`. `files` maps relative names to SHA-256 hashes. Runtime/plugin inventories, not neighboring files, decide what ships. Do not read plugin folders, dependency storage or private include files in `build`; compatible old runtime/include formats are interpreted only by the resolver, with warnings.

When requested, `source` comes from `prepareSourceDelivery` in [Source export](source-export.md#reusable-staged-source-api), not a second packager-owned source scan. The panel supplies the effective source and its owning dependency workspace to that producer; neither path reaches `build`. The source export's migration, exact pnpm lock, neutral-runtime and leak/completeness requirements apply unchanged. A local package nested inside another local package and also directly selected still has a known source-staging limitation; keep that layout out of delivery until the separate source-staging fix, rather than adding a fallback bundle here.

Hosted targets must copy the inventoried `config.json` to their installed host config filename without reconstructing it from `selection`. `project.config` is the complete deeply frozen counterpart of those bytes, including provider settings, skeleton profile, mesh descriptor and supported auxiliary settings; `selection` is only a role summary. The shared `stagedHostConfig(tree, config)` helper checks bytes against the inventory and metadata. Online launch metadata is frozen during staging, not patched by targets. Desktop copies config bytes unchanged; native source staging retains the same snapshot independently of app-source pruning.

Both trees and project metadata are frozen by contract. The target's only writable root is `out`; keep temporary generations beneath it too. Async-local filesystem checks protect both trees and refuse original source/workspace reads. Both fingerprints are checked after preparation and after target execution, including failed builds. This also supports a future target writing into an existing folder it owns; it grants no authority to overwrite user files or invoke Git.

For **one release**, a packager without `needs` receives the old `PackagerBuildOptions` signature, with all app/runtime/plugin paths redirected to the verified snapshot. That shim retains its old `workDir`, emits a migration warning, and does not permit direct source/plugin-folder reads or raw subprocess calls. No automatic shim expiry date is encoded; remove it in the following release migration. The built-in desktop compatibility entry point still takes this path.

## Reviewed external-tool operations

Raw `spawn`, `exec`, `execFile`, worker creation and native addon loading remain forbidden in target builds. Use the fixed `archiveVerifiedFolder(folder, file)` capability for ZIP output: it accepts checked paths, not a shell command, and archives the complete directory including hidden files.

A trusted packager needing signing or native build/device tools may additionally implement `prepare(input)`. This is a resolve-time hook, before target execution, not an installation hook. It must validate the explicitly provisioned toolchain and existing signing identity, bind commands/arguments to this invocation's immutable metadata and output paths, and return named **zero-argument** operations:

```ts
async function prepare(input: TargetBuildOptions) {
  // Read and validate only explicitly configured machine resources here.
  // Capture credentials privately; never return them in target metadata or log them.
  return {
    signPackage: {
      reads: [checkedKeyFile, checkedToolDirectory],
      locks: [exclusiveIdentityLockFile],
      subprocesses: true,
      async run() { /* fixed reviewed signing operation bound to input.out */ }
    }
  };
}
// In build(input): await input.tools!.signPackage();
```

Core binds these operations before entering the target boundary. During an operation, JavaScript reads are extended only to its declared resource paths, writes remain under `out` except for exact declared lock filenames, and only that operation may invoke native subprocesses. Extra resources cannot overlap either verified tree or the output tree, and volume-root grants are refused. A build cannot register operations, supply command/callback arguments, borrow another capability set, nest a target boundary or retain tool permissions after the call. Boundary violations still fail the build if caught inside an operation.

**Review the operation implementation and resource scope**, not merely its declaration. `prepare`, its supplied tool library and spawned native programs are trusted installed code, just like explicit setup hooks; this is an operational boundary, not an OS sandbox against a malicious packager/native tool. Native programs are not filesystem-sandboxed. Give them fixed inputs/output paths, a child-only environment and an explicit toolchain, never PATH/global discovery, user-supplied commands or an unrestricted build-wide subprocess exemption. Redact credentials from all errors/logs, preserve keys and old output, and check artifact paths and identity after tools finish. Device commands belong only to an explicit device action; packaging must not auto-install, reboot or activate a device.

The bundled headset operation generates its project under `out/.headset-work/`, embeds inventories under `app/src/main/assets/app/` and `app/src/main/assets/source/` **before compilation/signing**, and either opens the canonical published launch URL (Embed off, no built-app assets) or runs the built app from a secure WebViewAssetLoader origin (Embed on). Its explicit library setup warms both template caches; see the [Headset template and device limits](../embedded/plugins/platform-headset/README.md#pipeline-inputs-and-embedded-source). Its generated app Gradle configuration sets a nonempty no-op asset-ignore pattern (`!.`) instead of the defaults that omit dot/underscore paths; the child environment supplies the same merger fallback. This changes only generated output, never author source or the toolchain.

The actual post-signing APK is inspected as a ZIP, and the exact bytes read for publication are checked again. Every managed asset entry must match its inventory path and SHA-256; missing, extra, duplicate, malformed or changed entries fail before any versioned output is written. Verification handles stored/deflated data and APK signing-block gaps, checks CRCs and bounded sizes, and refuses unsupported ZIP64/multi-disk/encrypted managed entries. A pre-compilation directory check alone is not delivery proof.

Only its reviewed operation sees the provisioned toolchain and signing resources. Offline tool caches live under `out/.headset-cache/gradle`; provision the needed cache explicitly. No tools, keys or dependencies are implicitly installed.
