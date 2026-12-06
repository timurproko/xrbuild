## Context

`workspace-preparation` (#131) put every prepared kind behind one preparation list (`preparations.ts`) and planned
this follow-up. Its design lists the receipts that hold absolute paths and asks for a decision on state folder keys.
The owner decided: (1) the format as designed, version 2 with root ids resolved by the reader, root-relative paths
and an inputs hash, version 1 still read; (2) new location-independent keys with a read fallback to the legacy
absolute-path key, no re-key migration, the first Rebuild writes the new key and format; (3) kinds move one at a
time, each with its input set and tests.

## Goals / Non-Goals

Goals: the shared format and key helper; native plugins and bundled project builds on version 2 under new keys.

Non-goals: host, services, embedded workspace, embedded working copies, effective output, cache maintenance of
working generations and prepared runtimes (later changes, below); what the development snapshot copies,
`node_modules`, removing `dev-workspace.ts` rewrites and settings files (`workspace-snapshot`); what any kind builds.

## Decisions

1. **Receipt module.** `receipts.ts` owns the format: `{ version: 2, kind, owner, paths, inputs, status, ... }`
   plus kind fields. Roots: `core` (canonical core), `workspace` (canonical user workspace), `user`
   (`~/.xrbuild`). `owner` is the root the receipt's state folder belongs to; each entry of `paths` is
   `{ root, path }` with a forward-slash root-relative path that must stay inside its root. The reader resolves
   roots from the current core and workspace, so a copied workspace resolves to its own folders. `inputs` is a
   64-hex sha256 the kind computes from content and root-relative names only. A version 2 receipt is recognised by
   `version: 2` together with `kind`; a receipt without `kind` is read by the kind's legacy reader.
2. **State keys.** `stateKey(root, relativePath)` hashes `<root id>\0<relative path>` (forward slashes, lowercased
   on Windows as today) to the same length and prefix each kind uses now. `stateFolder(newRoot, legacyRoot)`
   returns the new folder when it exists, else the legacy folder when it exists, else the new folder; writers always
   write the new folder. The legacy folder is never deleted or rewritten.
3. **Native plugins (first kind).** Key: `b-` from `core` plus the core-relative plugin source, `w-` from
   `workspace` plus the workspace-relative source. Input set: the plugin's source files that `nativePluginPlan`
   already lists (content and root-relative names) and the plugin SDK compatibility (`coreNativeCompatibility`:
   SDK headers and `deps.lock.json`). A version 2 receipt is fresh when its inputs match; a version 1 receipt keeps
   today's core/source check and source-time freshness. Workspace plugins keep building into their own
   `build/` and `bin/`; only the receipt location and content change.
4. **Bundled project builds (second kind).** `build/projects/<key>` for bundled builds gets a key from `core` plus
   the core-relative project source and the storage key; `projectStateKey` stays as is for run settings
   (`config/projects/<key>/run.json`, a settings file) and for keys already recorded in embedded working state. The
   `build.json` receipt (root and generation copies) moves to version 2; its output inventory is already a content
   hash. `cache-maintenance.ts` follows the same folder lookup and reads both versions.
5. **Order and split.** This change: the module, native plugins, then bundled project builds. Later changes, one
   kind each: `workspace-receipts-host` (host build), `workspace-receipts-services` (services and the embedded
   workspace `e-` folders, which share a key and runtime path), `workspace-receipts-working-copies` (embedded
   working copies, effective output and cache maintenance of working generations), `workspace-receipts-runtimes`
   (prepared runtimes). All kinds in one pull request would touch about ten modules and their readers; it is split
   so each can be reviewed with its own input set.

## Not implementable as written

- **Version number.** The host receipt, embedded working state (`state.json`) and effective output
  (`effective.json`) already write `version: 2` in their own shapes. `version: 2` alone cannot tell the shared
  format apart; readers also require `kind` (decision 1), which no existing receipt has.
- **One owner root per receipt.** Most receipts record paths in two roots: a state folder in the workspace and a
  source in the core (bundled plugins, host, services), or a runtime in `~/.xrbuild` and a source in the workspace
  (prepared runtimes). Each recorded path carries its own root id; `owner` names the state folder's root.
- **A fourth root.** Embedded working copies live under the projects folder, which can differ from the workspace.
  `workspace-receipts-working-copies` needs a `projects` root id or must keep that kind on legacy keys.
- **Toolchain in the input set.** No receipt records a toolchain identity today, and only the host build probes
  Visual Studio. This change leaves the toolchain out of the native input set, as today; adding it would mark every
  native build stale on a toolchain update and is a decision for the owner.
- **Output fingerprints with inode and time stamps.** The host receipt's `output` and the services `output` hash
  inode numbers and modification times, which a copy changes. Those kinds cannot be valid after a copy without a
  content-based output check; their changes must decide that (content hash or names and sizes).
- **Prepared runtime receipts are written by plugins.** The panel only reads `.xrb-hand-mesh-runtime.json`; plugin
  setup code writes it with an absolute `source`. Moving that kind changes the plugin contract or relaxes the reader
  to accept a matching inputs hash.
- **Copied workspace scenario.** "A copied workspace is ready without rebuild or rewrite" holds for all kinds only
  after the last kind moves and `workspace-snapshot` decides `node_modules` (services and working copies are pnpm
  installs). This change states it for the kinds it moves.
- **Package graph stamp.** `node_modules/.xrb-package-graph` already hashes relative paths and content; it needs no
  change and its folder is `workspace-snapshot`'s.
- **Plugins outside every root.** A workspace plugin whose source is outside the workspace (and core) has no
  root-relative path; it keeps the legacy key and a version 1 receipt.

## Risks / Trade-offs

- [Two cores sharing one user workspace share one state folder per kind] → Legacy keys separated them by absolute
  core path; new keys do not. The inputs hash still marks the other core's build stale, so they alternate Rebuilds
  instead of using a wrong build.
- [Native freshness reads plugin sources] → Version 2 freshness hashes listed source files on each readiness check
  instead of comparing times; plugin sources are small, and the hash replaces the time scan for those plugins.
- [Legacy folders stay on disk] → They are read only while the new folder is absent and are removed when the owner
  drops the fallback.
- [Copied CMake build folders] → A workspace plugin's `build/` holds absolute CMake paths; readiness uses only
  `bin/`, but an incremental Rebuild in a copied workspace depends on what the snapshot copies (`workspace-snapshot`).
