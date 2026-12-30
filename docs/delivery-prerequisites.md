# Delivery prerequisites

Build freezes the effective app/provider/profile and committed hand choices once. A selected plugin can declare a bounded data-only graph in `xrb-delivery.json` at its source root. This references existing version 2 payload manifests instead of introducing a second file-inventory format. Build never installs, downloads or evaluates plugin code to resolve it.

```json
{
  "version": 1,
  "nodes": [
    { "id": "terms", "label": "Tracker notices", "kind": "notice", "payload": "notices.json", "redistributable": true },
    { "id": "models", "label": "Current models", "kind": "payload", "payload": "models.json", "notices": ["terms"], "redistributable": true,
      "when": { "hand": true, "settings": { "profile": "current" } } },
    { "id": "driver", "label": "Camera driver", "kind": "external", "check": "Compatible camera driver", "guidance": "Install the supported camera driver", "when": { "hand": true } }
  ]
}
```

A payload manifest is `{ "version": 2, "files": [{ "from": "bin", "include": ["models/current.bin"], "redistributable": true }] }`. `payload` is a contained relative JSON path; `to` optionally prefixes its destinations. Selected provider graphs must also include their DLL. Model, configuration, selected rig-calibration and notice files are independent prerequisites; missing any required item blocks output. No author config-folder lookup is a substitute for a portable snapshot.

Node IDs become origin-qualified identities such as `workspace:tracker/models`. `requires` and `notices` accept local node IDs or explicit origin-qualified references to other selected owners. Notice references must resolve to notice nodes. Graphs have at most 128 nodes per owner, 512 total, 64 edges per list and depth 64; cycles, unknown owners/fields/versions, collisions and excessive bounds fail. A declaration/payload JSON is at most 64 KiB. Existing plugin payload compatibility retains warnings and ordinary filename restrictions when no graph is supplied.

`when` supports only `hand`, `mesh`, `contexts` (embedded, online, desktop-export), and up to eight exact `settings` comparisons. Provider comparisons use the frozen effective provider configuration. A catalog plugin may supply multiple selected providers: its graph resolves once and includes the union requested by their separate setting snapshots. Each predicate must match one complete snapshot; settings from different providers are never merged. Each selected provider retains its own configuration and staging destination. Duplicate owner records must agree on source/dependency/bin/user roots, and repeated records for the same consumer must agree on settings; inconsistent records fail even without a graph. No scripts, dynamic expressions or environment discovery are allowed. All eligible nodes are roots; dependencies cannot contradict their own conditions. Unselected payload storage is never inspected or prepared. Filesystem paths and credentials are not labels/checks/guidance; these are bounded plain display text.

Every selected software node needs `redistributable: true`; every payload entry must also explicitly approve redistribution. Non-notice payloads require notice references. A receipt proves consistency, not legal rights. External device/driver checks and setup guidance remain destination requirements, not a claim that the build machine certifies another machine.

## Backward-compatible payload variants

Keep the original `xrb-delivery.json` node and its default payload usable without the opt-in key. A frozen older core
compares settings exactly: it does not treat an omitted key as `false`. Declare replacements in an optional top-level
`deliveryVariants` map in `xrb-plugin.json`, which older cores ignore:

```json
{
  "deliveryVariants": {
    "accelerated-runtime": [
      { "when": { "settings": { "fallback": true } }, "payload": "package/with-fallback.json",
        "runtime": { "id": "engine-payload", "generation": "accelerated-with-fallback-v1", "program": "app_tracker.dll" } }
    ]
  }
}
```

The map keys name existing `payload` or `runtime` nodes. Each list contains one to eight alternatives with one to eight
exact `when.settings` comparisons and a contained v2 `payload` reference. Supply the entire `runtime` descriptor for a
`runtime` node; omit it for a `payload` node. The alternative inherits the node identity, predicate, notices,
prerequisites, redistribution approval and destination. The original node still decides eligibility. In this example,
its predicate should require the accelerated engine, so a saved opt-in does not choose this payload in other engines.

With no match, current core uses the original payload. A match replaces it rather than adding files to it. Multiple
matches for one eligible provider, or disagreement between eligible providers of the same owner, refuse Build.
Preparation and resolution use the same selection; they do not inventory or prepare the unused alternative. An
unavailable or invalid selected payload does not fall back to another one. Staging rechecks the plugin manifest,
delivery graph and selected inventory before publishing. The raw `readDeliveryDeclaration` API still reads the base
graph; use delivery resolution for the checked selection. Declare the new switch in
[`conditionalSettings`](embedded-extensions.md#conditional-runtime-settings) so it is absent on older cores.

## Correction and Embed

Embed chooses only whether app content is local or opened from its published address. Both modes carry the same selected tracker and CPU mesh closure; Embed off still requires the canonical published address. It never adds a mesh packageability restriction.

New online mesh builds also freeze `handMeshAdmission` version 1 with mode `published`, an opaque stable publication `appId`, canonical HTTPS `url`, exact `origin` and `route` (pathname, query and fragment). This comes from the selected publisher/app identity, not a package title or page assertion, and is inventoried with the provider/profile/mesh config. No route-prefix or origin-wide permission is granted; unsafe or credential-bearing addresses refuse Build. Before starting an online mesh Build, the panel makes a credential-free HTTPS check of the selected publication, with normal certificate validation, a ten-second total allowance and at most five redirects. A different final address refuses Build with the final address and guidance to update the publisher, publish again and rebuild; Build never silently broadens admission or adopts another identity. Unsafe redirects, unreachable content and HTTP errors likewise refuse before packaging. This checks current HTTP redirects, not future server changes or JavaScript navigation. No-Hand, mesh-off and embedded Builds retain their existing preconditions. Targets preserve its exact config bytes. Old online packages without admission metadata remain skeleton-only until rebuilt; no credential is stored in either package or published content.

Portable correction snapshots are not supported. An enabled correction does not block Build: one isolated policy logs that correction is not carried into the package and the packaged app runs without it. The portable closure report records this omission and no live correction descriptor/credentials are included.

No-Hand builds ignore unused hand choices. Disabled layers are not active. Web preview/publication exclusions are unchanged. Desktop-native source resolution is an embedded context independent of the saved package mode (Embedded or Published). Rebuildable source still has its documented development tool requirements; an offline built-app native export launcher is a separate consumer step.

The staged host `config.json` is the authoritative portable snapshot. Targets copy its checked bytes, not a reconstruction of provider role names: selected provider settings, skeleton profile, mesh descriptor and auxiliary configuration remain coupled to the same inventoried payloads. Both target signatures receive its deeply frozen metadata counterpart.

A selected provider's text runtime setting may declare [`targetMachinePath: true`](embedded-extensions.md#target-machine-runtime-settings).
Only that provider's direct `plugins.<provider>.<setting>` value in frozen `config.json` can then carry an absolute
filesystem path. Admission is resolved from the selected catalog owner and checked declaration, not a setting-name
heuristic, staged flag, string allowlist or supplier review. Windows drive, UNC and POSIX absolute paths are supported;
file URLs and device namespace paths gain no permission. Empty and relative values retain their existing behavior.

The repository, actual integration workspace, user profile, app/source/dependency/preparation roots and build work,
staging and output roots remain protected, including normalized traversal, alternate separators/case and encoded
spellings. Existing protected-author normalization and byte-backstop checks apply; conservative author-fingerprint
matches also refuse a target value. A declaration never waives credentials, prohibited branding, membership, hashes,
imports or other leak checks. The final gate excuses only the exact admitted JSON location and value, not identical
text elsewhere. Shared native-source delivery binds a fresh permission to its final config and preserves strict source
checks; Desktop still copies and reconciles exact installed configuration bytes for both Embed modes.

The **build job log** states that the package carries a target-machine path setting, naming provider, setting and
exact value. That file is an external target prerequisite: Build never probes, reads, validates or copies it. The
portable closure summary does not duplicate its absolute value outside the authorized config node. The plugin's
existing Settings editor remains its only editor; no Hands control, per-preset storage or packaged notice is added.

Graphs and selected payloads are rechecked through staging. Errors name the qualified prerequisite, failed condition and explicit preparation/rebuild recovery; prior published output is untouched. No private integration is made distributable simply by this core contract.

## CPU packageability

A version 2 `handMesh` declaration must explicitly declare `packagePolicy`. A processor with no execution choice attests fixed CPU execution with `{ "version": 1 }`. A selectable processor identifies its own setting and the schema-valid values that execute on CPU:

```json
{ "packagePolicy": { "version": 1, "execution": { "setting": "compute", "values": ["threaded"] } } }
```

The core knows neither integration names nor a required setting name/value. It validates settings without changing them, compares against the declared CPU values and refuses anything else. No non-CPU generation, target execution-mode probing, settings projection or mode fallback is packaged. Missing CPU policy also refuses delivery rather than guessing. A policy may declare `launch: { program, cwd, args }` for portable boots and isolated native engines. Program is relative to the mesh package root; cwd is an inventoried directory there (or `.`). Otherwise the checked declared CPU program is used.

Launch arguments distinguish literal switches/scalars from filesystem operands. Strings permit bounded switches/scalars such as `-u`, `--quality=cpu` or `0.5`, not path-looking strings. Declare every file/directory operand explicitly, including file-valued flags:

```json
{ "launch": { "program": "python/python.exe", "cwd": "service", "args": ["-u", { "file": "boot.py" }, { "file": "models/weights.bin", "flag": "--model" }, "--models", { "directory": "models" }] } }
```

This emits `-u boot.py --model=models/weights.bin --models models`. File operands must exactly match a packaged inventory entry **relative to packaged cwd**; directory operands need an inventoried descendant. Existing files in the author's runtime that are not shipped do not qualify. Only canonical forward-slash relative paths are admitted: Windows/POSIX rooted paths, UNC/device/drive-relative paths, backslashes, traversal, URLs and unsafe segments fail, including flag values. The implicit development `args` fallback receives the same package-only validation; a path-bearing development launch needs an explicit package launch mapping. Run's development arguments remain unchanged.

The Build button is disabled with the same reason as the resolver; a non-CPU preset says: “Hand mesh is not supported in packages unless it runs on CPU. Change the preset's mesh to CPU or choose another preset.” Correction and Embed do not add disabled-Build reasons. The existing Hands preset status pill is unchanged: no new pill, state or label. Run and Publish do not use packageability checks. Support is checked against the saved preset, not live run overrides; pending/failed reads cannot enable Build.

## Prepared runtime name exceptions

Only a full checked prepared-generation receipt can grant operational-name relief for its exact files. Runtime entries require explicit `redistributable: true` and checked notices, either graph notice dependencies or top-level payload `notices: ["LICENSE.txt"]` paths that are actually included. Declaring a notice path without its bytes fails. Consistency and legal approval remain separate.

A `runtime` graph node declares `runtime: { id, generation, program }` and a v2 `payload` reference. Any selected owner (including a provider with no mesh) can use a prepared payload generation: setup produces the existing checked receipt using `deliveryRuntimeDeclaration(node)` and `meshRuntimeReceipt`, and Build verifies that descriptor and source/output inventory without executing it. Here `program` is the contained receipt anchor; a data/library payload is never launched by resolution. A mesh's own runtime uses its actual declared processor receipt. No arbitrary runtime-source string substitutes for preparation.

### Build prepares a missing generation

Resolution never prepares anything. Before staging, the Build job (and source export) checks each selected `runtime` node's generation exactly as resolution will. When one is missing or does not check and its plugin exports `delivery-runtime-setup` in `xrb-plugin.json`, the panel imports that module and awaits `prepare({ node, settings, owner, sourceRoot, dependencyRoot, userRoot, core, workspace, log, signal })`. `node` is `{ id, label, runtime }`; `settings` holds the plugin settings of every app role that selected it. The module writes the generation with its receipt from files on this machine, without prompts or downloads, and logs through `log`. The panel checks the generation again and fails the build, naming the runtime, if it still does not check. One preparation per generation runs at a time. A plugin without the export is unchanged: the prerequisite is reported blocked.

### Build prepares a missing declared dependency

After runtime preparation and still before resolution, the Build job (and source export) lists the `deps.json` dependencies projected by `from: "dependency:<id>"` entries of the payloads it will read, and those named by the `dependency` of every entry in a payload's `vendorPathExceptions`, whose pinned files resolution reads too. Those payloads are the included nodes of each used plugin's `xrb-delivery.json`, or else its version 2 `xrb-runtime.json` and, for the selected mesh layer, its `xrb-mesh-payload.json`. Unused plugins and excluded nodes are not read. The mesh layer owns only dependencies here; its runtime is prepared by its mesh runtime setup. Each dependency is checked against `deps.lock.json` exactly as staging pins it: an archive by `.fetched-sha256`, a file or directory by the bytes of every pinned member; unpinned extra files are not read. When one is missing or differs and its plugin exports `delivery-dependency-setup`, the panel imports that module and awaits `prepare({ dependency, owner, sourceRoot, dependencyRoot, userRoot, core, workspace, log, signal })`. `dependency` is `{ id, kind, dest }`; the module writes `dependencyRoot/<dest>` and returns. Unlike a runtime preparation it may download, so it logs the size and source through `log` before fetching, and should reuse archives the plugin's runtime install already downloaded. The panel then checks every pin again and fails the build naming the first missing or different file. One preparation per dependency destination runs at a time; a second Build waits for it. Without the export, Build stops before resolution naming the dependency, its plugin and the reason; the plugin's README holds the step to run.

The resolver mints non-serializable capabilities binding source/generation/receipt/declaration, exact bytes and destination mapping. Neither `from: "runtime"`, a legacy source root, a destination prefix nor a manifest flag grants that privilege. Plugin-source boots and ordinary dependency files retain the normal gate. Copying/reverification reject forged tokens, replacement bytes and unsafe remappings.

Required source/header/library/test/build/config names may pass, but dot-files/directories, credentials, private keys/certificates/keystores, reserved/unsafe paths, links, case collisions, author receipts/paths and build-tool markers remain refused. Author receipts are verification inputs only; no runtime-wide leak waiver exists. Existing hidden app-source dependency support is unchanged.

## Reports and current delivery boundary

`closure-summary.json` accompanies the verified host runtime (or root of a web-only staged tree). It records included/excluded/blocked/external prerequisite reasons, dependency chains, checked generation/digests, counts and bytes. Totals count unique staged paths and exclude the summary itself to avoid self-reference. Per-node logical attribution can overlap shared dependencies; totals are deduplicated by actual destination. Excluded unvisited inventory sizes are unknown, not fabricated; their shipped bytes are zero. Source paths, author receipts and live credentials never enter the summary. Target code reads the same verified tree, not original plugin folders.

The job log separately records actual resolve/stage/verify/target durations and the actual regular archive file size when available, not a packager estimate. Install and peak-disk figures remain explicitly unavailable until measured. Abort signals stop inventory/hash/copy/scan work between bounded chunks/files; incomplete staging never publishes output.

Hosted Hand format adapters now derive expected installed paths and SHA-256 from the closure and reconstruct final artifact bytes before exclusive publication. Desktop checks the actual ZIP, not just its input folder. Unsupported Hand target adapters refuse with update guidance; private target migration/installation is not certified by core fixtures. Notices remain plain package files only, with no packaged prompt, dialog, banner, console message or first-run step.

Packaged mesh now has an asynchronous Verifying phase with its own fixed five-minute limit before the full processor Preparing allowance starts. Exact membership/hashes, initial/active consumer watchdogs and cancellation/owned cleanup remain mandatory; negotiated SDK state reporting preserves older consumers. See [native verification evidence and limits](hand-mesh-plugins.md#offline-package-payloads).

Optional user-supplied prerequisite declarations and shared-dialog delivery are described in [the first-run contract](user-prerequisites.md). Native first-run execution follows that separate contract; neutral offline built-app exports remain separate consumer work. Current graphs do not claim to implement user provisioning or grant distribution permission for model data. Published-content mesh execution now uses the package's exact frozen app admission and a document-bound native page bridge, not expanded loopback CORS. CEF validates the owning top frame and revokes mesh access on navigation, redirects or context loss; another app on the same origin, frames and replay cannot attach to mesh. Independently document-scoped skeleton input and host metadata remain available after refused URLs, redirects and SPA route/fragment changes, without any browser-wide loopback exemption. The hand module remains local, while published app content still requires network. See [admission and measured browser policy](hand-mesh-protocol.md#published-package-document-admission). Generic native fixtures establish this transport boundary, not private tracker/model/hardware acceptance.
