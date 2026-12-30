# Optional packager setup

A workspace packager can offer a guided toolchain installation without adding platform-specific commands to the public core. The packager module already exports `name`, `target`, `identityFields`, `validate` and `build`. Add **both** optional hooks when the platform needs tools that are not already installed:

```ts
async setupStatus(options) {
  // options?.identity is the selected app's resolved package identity, frozen by the panel.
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

The panel checks status for the selected project and packager, passing `{ identity }` with the same resolved package identity used by Build; only `ready` enables **Build package**. Existing no-argument hooks remain compatible. A tool-only setup-step recheck may omit the app identity. Packagers may prepare local machine identity during an explicit Build through optional `prepareBuild({identity, log, signal})`, called inside the job before staging or replacing output. Status and tool setup remain read-only for signing: a safely absent identity eligible for automatic creation is ready-to-build, while partial or invalid identities block with preservation guidance. Existing complete identities are never replaced. Headset's signing row simply shows Ready for absence; only its build log records creation and private backup location. `setup-required` replaces it with **Setup**. The separate `/api/projects/<id>/package-setup` action runs setup as a background job. After setup, the server checks status again and marks the job successful only if tools are ready. The dialog then closes; the developer starts **Build package** with a separate click. Failed jobs retain logs and allow retry. A packager without these hooks is unchanged.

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

Every selectable packager, including Headset, receives `project.embed` (boolean, default true) and, in Published mode (Embedded unchecked on other platforms), the selected publisher's canonical `project.launchUrl`. A packager that declares the fixed content policy `content: 'published'` offers no Embedded choice and receives the published URL without an `embed` member. The panel refuses an online build before starting a job unless that route is currently published. Legacy targets receive the same fields at the top level. Hosted staged `config.json` also carries `url` for online packages; host-based targets must omit `app/` in that mode. Published mode persists as `plugins.<platform>.embed: "false"`; returning to Embedded removes that key without changing identity.

For an online package, Build uses the same publication status as the Publish tab. Without a live publication, the platform-specific warning offers **Publish**, and the server refuses a direct Build request with 409 before any job starts. With a live HTTPS publication, Build packages the launcher for that URL. Whatever is live at that URL is what the package opens; there is no freshness comparison. In published Headset mode, changed Run settings and controller mappings need **Publish** again. In Embedded mode they need a package rebuild and reinstall.

A Build packages the Run settings it was accepted with. The panel takes them, with the controller mapping, when Build is pressed and before any tool check, preparation or wait for a host Rebuild; the host, plugins and compiled app are those found when the job starts. A display, tracker or plugin that has gone by then fails the job by name. Nothing is used in its place, and an earlier package is not touched.

The panel resolves plugin payload manifests before entering the target. `built` uses the neutral pipeline layout: `app/`, optional `runtime/` and `plugins/<name>/`, `config.json`, and optional `app-icon.png`. `files` maps relative names to SHA-256 hashes. Runtime/plugin inventories, not neighboring files, decide what ships. Do not read plugin folders, dependency storage or private include files in `build`; compatible old runtime/include formats are interpreted only by the resolver, with warnings.

When requested, `source` comes from `prepareSourceDelivery` in [Source export](source-export.md#reusable-staged-source-api), not a second packager-owned source scan. The panel supplies the effective source and its owning dependency workspace to that producer; neither path reaches `build`. The source export's migration, exact pnpm lock, neutral-runtime and leak/completeness requirements apply unchanged. A local package nested inside another local package and also directly selected still has a known source-staging limitation; keep that layout out of delivery until the separate source-staging fix, rather than adding a fallback bundle here.

Hosted targets must copy the inventoried `config.json` to their installed host config filename without reconstructing it from `selection`. `project.config` is the complete deeply frozen counterpart of those bytes, including provider settings, skeleton profile, mesh descriptor and supported auxiliary settings; `selection` is only a role summary. The shared `stagedHostConfig(tree, config)` helper checks bytes against the inventory and metadata. Online launch metadata is frozen during staging, not patched by targets. Desktop copies config bytes unchanged; native source staging retains the same snapshot independently of app-source pruning.

A host packager that declares an `id` identity field receives a frozen `packageStorage` contract in its host configuration, containing that ID and the app's optional Domain. Install the supplied configuration unchanged as `app.json` beside the host, and name the host executable `<id>.exe`; startup refuses a different executable identity. Build rejects a title or ID containing Cyrillic letters or exceeding 64 UTF-8 bytes, with an error naming the title. A host packager without an `id` field retains the legacy `dataFolder` contract.

The host, not the packager, handles the [first-start backup](development.md#windows-package-storage) inside a nonempty selected folder without the package's complete ownership marker. Keep the ID and Domain stable for releases meant to use the same storage. A change to either selects a different root; it does not migrate files between roots.

Both trees and project metadata are frozen by contract. The target's only writable root is `out`; keep temporary generations beneath it too. Async-local filesystem checks protect both trees and refuse original source/workspace reads. Both fingerprints are checked after preparation and after target execution, including failed builds. This also supports a future target writing into an existing folder it owns; it grants no authority to overwrite user files or invoke Git.

For **one release**, a packager without `needs` receives the old `PackagerBuildOptions` signature, with all app/runtime/plugin paths redirected to the verified snapshot. That shim retains its old `workDir`, emits a migration warning, and does not permit direct source/plugin-folder reads or raw subprocess calls. No automatic shim expiry date is encoded; remove it in the following release migration. The built-in desktop compatibility entry point still takes this path.

## Archived mesh runtime

A target that ships to a device-management service, whose import slows down with thousands of members, can receive a packaged hand mesh runtime as one file. Declare it on the target object:

```ts
export const packager = { name: 'station', target: 'host', needs: { built: true }, artifact, meshArchive: { version: 1 }, build };
```

`meshArchive` needs `needs.built` and a final artifact adapter; any other value (another version, extra keys) refuses Build with update guidance. When the package carries a mesh, `built` then holds `runtime/hand-mesh/mesh.json` (with its `archive` block), `runtime/hand-mesh/runtime.zip` and `runtime/mesh-supervisor.exe`, and no other `runtime/hand-mesh/` file. The target must:

1. Copy these three files byte for byte to the same places under the installed host root, like every inventoried file. Never unpack, rename or re-encode the archive, and never add files to `hand-mesh/`; the host refuses any other file there. Compressing the whole package container is fine.
2. List them in its own install inventory and artifact adapter like any other member; nothing is mesh-specific.
3. Never name a runtime file `mesh.json` or `runtime.zip`; Build refuses it. A mesh with a prerequisite works as with the loose tree: the host reads the prerequisite's files from its verified copy.
4. Expect each device's first start to unpack the archive into `mesh\<key>` under the package's selected data root (described in [Development](development.md)), with the app's loading bar showing it, and the device to need about twice the runtime size on disk. Nothing runs at install time.

A target without `meshArchive` keeps the loose tree. A desktop target gains fewer package members by opting in, but pays the first-start unpack and the copy's disk space, which a plain-copy install otherwise does not need. Format, limits and host behaviour: [Archived mesh runtime](hand-mesh-plugins.md#archived-mesh-runtime).

## Final hosted Hand artifact verification

A packager shipping native Hand content declares `artifact: { plan(input), inspect(file, visit, signal) }`. `plan` returns `{ version: 1, paths, generated? }`: `paths` maps every required `built.files` key to one installed relative path; expected SHA-256 always comes from the pipeline inventory. Only `app/` may be excluded for Embed off. `generated` contains deterministic format-owned metadata bytes, never replacements for config/runtime members. Missing coverage, extra sources, unsafe names and file/directory or case collisions fail.

`inspect` is a reviewed format adapter, registered with the packager rather than returned by `build`. It reads the **final artifact** and calls `await visit(installedPath, asyncByteChunks)` for each reconstructed file. The shared reconciler streams SHA-256 and exact membership checks; an archive success receipt or original-tree fingerprint is not proof. For hash-named containers, reconstruct actual installed destinations and visit their actual blob bytes, even if the native format uses a weaker digest. Planning runs with read-only access to the verified trees; inspection retains that boundary plus its quarantined output root. Neither phase can read original workspace/plugin folders or invoke raw subprocesses. An adapter is trusted installed code, not a sandbox against malicious same-user code.

Targets write candidates into a fresh pipeline-owned output generation. Successful readback precedes exclusive publication of the same checked bytes; changed candidates, cancellation, dropped runtime operational files (including `.lib`) or extra/duplicate/unsafe payloads leave prior versions intact. Desktop uses streamed classic-ZIP readback and canonical forward-slash member names; ZIP64, multi-disk, encrypted members and archives at or above 4 GiB are refused explicitly rather than truncated. Expanded payloads are bounded to 32 GiB and 131,072 installed files. Larger formats require a separately supported adapter, not an integrity bypass.

Real hosted Hand packagers without an adapter refuse with update guidance before build. Existing low-level no-artifact callbacks remain staging-only, never publish a regular Hand artifact, and cannot claim final package acceptance. Non-Hand legacy and existing signed web-asset paths remain compatible. Private target migration and real device installation are separate; core format fixtures do not certify them.

Third-party notices are carried only as ordinary package files. They introduce no packaged dialog, prompt, banner, console message or first-run step. This adapter contract does not add packaged UI.

## Local first-run prerequisite packages

An opting-in native target declares `needs: { built: true }`, `prerequisites: { version: 1 }` and its complete final-artifact reconstruction adapter. Desktop implements this signature. Station-style targets use the same local closure and host-relative mapping: keep the frozen config, converter/validator, supervisor and all prerequisite resources together beneath the installed host root. Both Embed modes carry identical local hand/prerequisite bytes; only app content and its authenticated published address change. No app page receives installer authority.

The runtime must come from the current reviewed, sealed managed host producer or an explicitly audited prebuilt artifact set; a sidecar/capability flag alone grants nothing. Unsupported targets, source-needing consumers and unreviewed/stale runtimes refuse with update guidance. Native source export of this consumer remains unsupported until separate destination-provenance work; do not rename a binary or relax the scanner. See [user prerequisites](user-prerequisites.md). The neutral station-format test exercises actual built/extracted packages, not a private installer or device certification.

## Reviewed external-tool operations

Raw `spawn`, `exec`, `execFile`, worker creation and native addon loading remain forbidden in target builds. Core's own file workers, which hash, copy and scan package files above 4 MiB, start outside the boundary and work only on files the build opened or checked inside it. Use the fixed `archiveVerifiedFolder(folder, file)` capability for ZIP output: it accepts checked paths, not a shell command, and archives the complete directory including hidden files.

A trusted packager needing signing or native build/device tools may additionally implement `prepare(input)`. This is a resolve-time hook, before target execution, not an installation hook. It must validate the explicitly provisioned toolchain and signing identity (already prepared by the explicit Build hook when needed), bind commands/arguments to this invocation's immutable metadata and output paths, and return named **zero-argument** operations:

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

**Review the operation implementation and resource scope**, not merely its declaration. `prepare`, its supplied tool library and spawned native programs are trusted installed code, just like explicit setup hooks; this is an operational boundary, not an OS sandbox against a malicious packager/native tool. Native programs are not filesystem-sandboxed. Give them fixed inputs/output paths, a child-only environment and an explicit toolchain, never PATH/global discovery, user-supplied commands or an unrestricted build-wide subprocess exemption. Redact credentials from all errors/logs, preserve keys and old output, and check artifact paths and identity after tools finish. Secret-bearing subprocesses must keep credentials off arguments and environment; the headset implementation feeds a fixed JDK helper on private stdin and signs with key objects in-process, then checks the final signature. Target options also carry the job's read-only cancellation signal so owned tools can stop and drain before releasing identity locks. Device commands belong only to an explicit device action; packaging must not auto-install, reboot or activate a device.

The bundled Headset operation generates its project under `out/.headset-work/` and embeds the source inventory under `app/src/main/assets/source/` before signing. Embedded builds also copy the verified `app/` inventory to assets and serve it to Meta's browser on localhost; published builds keep the canonical HTTPS launcher. See the [Headset template and device limits](../embedded/plugins/platform-headset/README.md#pipeline-inputs-and-embedded-source). The generated Gradle configuration sets a nonempty no-op asset-ignore pattern (`!.`) instead of the defaults that omit dot/underscore paths; the child environment supplies the same merger fallback. This changes only generated output, never author source or the toolchain.

The actual post-signing APK is inspected as a ZIP, and the exact bytes read for publication are checked again. Every managed asset entry must match its inventory path and SHA-256; missing, extra, duplicate, malformed or changed entries fail before any versioned output is written. Verification handles stored/deflated data and APK signing-block gaps, checks CRCs and bounded sizes, and refuses unsupported ZIP64/multi-disk/encrypted managed entries. A pre-compilation directory check alone is not delivery proof.

Only its reviewed operation sees the provisioned toolchain and signing resources. Offline tool caches live under `out/.headset-cache/gradle`; provision the needed cache explicitly. No tools or dependencies are implicitly installed. Headset creates a private local-development identity only during explicit Build when its app identity directory is wholly absent; it never replaces existing or partial material.
