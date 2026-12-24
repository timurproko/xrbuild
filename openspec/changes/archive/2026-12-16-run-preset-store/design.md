# Design

## Context

The archived `run-preset-resolver` design defines the agreed model and four-PR sequence. This is PR 2 only. The existing `run-presets-state.ts`, `run-model.js` and `project-run-settings.ts` still serve current panel behavior, including legacy bindings and bundled app overrides. Do not extend those envelopes or have their callers read the new model yet. Hands and Debug already own their own records with stable IDs.

### Approved source decisions

From [`run-preset-resolver/design.md`, “Agreed model for later PRs” and the PR 2 row of “Four-PR roadmap”](../archive/2026-12-16-run-preset-resolver/design.md):

> One preset list per Run platform. Switching Run platform switches the list.
>
> Platform scopes the list; it is not an editable value in its preset payload. No multi-platform sections.
>
> Working copy, library and live changes are separate. A named preset only changes on explicit Save.
>
> Use passive, bounded typed opt-ins with an owner-qualified semantic schema version for plugin contributions; separate local installed-schema admission. Preserve safe unknown/unavailable data but do not execute or ship it without validation.
>
> Retain the distinction between an explicit Render value and App default/Inherit. Dev server is not stored in a preset.
>
> Hands parameters remain in the Hands library, not copied into the app preset.
>
> Add an initially empty, revisioned workspace library and separate app working copy for the new model. Define typed portable plugin admission in the new schema, separated from local bindings and installed capabilities. Check atomic writes, stale-revision refusal, corrupt input handling and unavailable-owner preservation for new records. No import or compatibility with old preset stores.

The approved model drops old records **at cutover**. PR 2 neither reads nor deletes them. The file names, limits and interfaces below make the approved behavior concrete for this PR.

## Goals / Non-Goals

- Return typed saved snapshots with revisions, independent of resolution, app launch, jobs, browser state and devices.
- Keep the new format deliberately incompatible with the existing records. No importer, fallback reader, seeding or cleanup of old data here.
- No UI, operational reads or writes, live edits, delivery decisions, capability fallback, preset matching, automatic reference cleanup or changes to the standalone Hands and Debug stores.

## Decisions

1. **One portable payload codec for both stores.** Pass the Run platform explicitly; it is a key on the storage envelope, not in values. Admit only fields that apply to that platform, based on the Run and feature contracts, not on whether a device or plugin is currently installed. General covers logical display/monitor selection, Input, Fullscreen, Perspective and the applicable Headset input controls (Hand ray and Controller models); never reuse the old host envelope for Headset. Mouse stores cursor style/scale where applicable, not preview or browser-only state. Reuse shared Render value validators and keep unset/Inherit distinct from an explicit override, including one equal to an authored default. Preserve explicit false and explicit empty input sets. Store a Hands-library preset ID, not an app-private Hands profile; store Debug layout IDs as a normalized, duplicate-free set, including an explicit empty set. Validate ID shape without opening those libraries; PR 3 resolves their existence and content. Display/monitor selections use portable semantic identities; monitor numbers, serials and concrete hardware bindings are not values, and mapping an identity to a real device is later local resolution.
2. **Portable plugin data is an explicit opt-in, not arbitrary plugin config or old Run declaration bindings.** Define a passive declaration checker bound to the declaring owner identity supplied by trusted discovery, with exact semantic schema version and platform scope. Keep a distinct structural codec for stored blocks; allow bounded booleans, finite constrained numbers and enumerated tokens, not free-form strings, executable declarations, arbitrary blobs, paths, or schema-supplied bindings. Enforce counts, byte budgets and strict keys. Distinguish structural validity from checked admission against the exact owner/version and field declaration; callers cannot supply authority through the record. A missing owner/version, or values no longer admitted by the exact installed schema, are diagnostic states, not permission to use the block. Return structurally safe stored values and keep unchanged opaque blocks through unrelated writes in both stores. Refuse caller-supplied new or changed unadmitted blocks; the separate, revision-bound preset copy preserves blocks from a checked saved record, not from caller input. Explicit removal is distinct from silent repair. Local bindings, installed capabilities and their operational checks remain separate. PR 2 supplies these typed seams without changing plugin discovery or consuming the blocks in any runtime.
3. **Separate workspace and app persistence.** Use new versioned files under writable workspace config, one workspace document with three independently ordered lists and a separate document per trusted project identity (use the workspace-owned app state convention, not a caller-supplied path, a display name, an authored manifest or a read-only product directory). App entries hold values by Run platform, with any optional previous-preset ID kept as metadata only; no active platform or selection authority is stored by this layer. Library entries have stable IDs, bounded names and a stable menu order within the platform. Each store has its own revision and returns detached data. Saving working values neither changes a named record nor sets the platform; editing or deleting a record never changes working values. Expose read and revision-checked, platform-scoped mutation interfaces for later callers, with no route changes.
4. **Fail closed and replace atomically.** Use the workspace path guard and bounded, identity-checked reads; only genuinely missing files produce empty state, without creating files. Use an exclusive writer lock and a unique exclusive temporary sibling, recheck the expected revision under the lock and before replacement, then atomically rename only checked bytes. Give committed writes a fresh opaque revision and detect external byte changes; an old revision must not become current again after ordinary edits restore identical values. Surface conflicts or corrupt/unsupported/unsafe data without automatic repair, leaking contents, or deleting a prior committed file; clean up only the temp/lock owned by that writer. A reader sees the previous or new complete snapshot, not an in-place rewrite.

## Implementation contract

### Files

| File | Responsibility |
| --- | --- |
| `packages/control-panel/src/portable-run-values.ts` | Platform and payload types, strict storage-shape validation and portable normalization. Reuse typed Render and cursor validators; no provider, manifest or preference readers. |
| `packages/control-panel/src/portable-run-plugins.ts` | Passive declaration checker, structurally safe plugin block codec, exact-owner registry and admission diagnostics. No discovery, application or local schema bindings. |
| `packages/control-panel/src/portable-run-files.ts` | Internal bounded JSON reads and reusable revisioned atomic write protocol. Use `project-access.ts`'s workspace path guard; keep fault injection internal to this module's test boundary. |
| `packages/control-panel/src/portable-run-store.ts` | Add the new files, envelope validation, platform-scoped library mutations and separate app working-copy IO. |
| `packages/control-panel/src/extension-catalog.ts` | Extend project discovery with structured rejected-candidate identities only; leave `projects`, `problems` and existing consumers unchanged. |
| `packages/control-panel/test/portable-run-values.test.ts` | Pure payload cases. |
| `packages/control-panel/test/portable-run-plugins.test.ts` | Pure declaration, admission and opaque-data cases. |
| `packages/control-panel/test/portable-run-store.test.ts` | Inert filesystem fixtures for both stores and the common writer. |

Update this change's `tasks.md` as outcomes land. Apart from the additive catalog metadata, no edits to existing product consumers, legacy stores, installed plugin declarations, runtime manifests or user-facing docs are needed. Read `ui/shared/models/platform-declarations.js` and `embedded/plugins/platform-headset/packager/src/run-declaration.mjs` as sources for field semantics, not as record codecs.

### Payload v1 (used by both versioned envelopes)

```ts
type RunPlatform = 'browser' | 'desktop' | 'headset';
type DisplayChoice = 'desktop' | `provider:${string}`;
type MonitorChoice = 'primary' | `slot:${string}`;
type PointerInput = 'mouse' | 'keyboard' | 'hand';
type HeadsetInput = 'hand' | 'controller';
interface GeneralHost { monitor?: MonitorChoice; inputs?: PointerInput[]; fullscreen?: boolean; perspective?: boolean }
interface GeneralHeadset { inputs?: HeadsetInput[]; handRay?: boolean; controllerModels?: 'off' | 'realistic' | 'simple' }
interface PortableMouse { cursor?: CursorStyle; cursorScale?: number }
interface PortableHands { presetId: string }
interface PortableDebug { layoutIds: string[] }
interface PortableRender extends RenderingChoice { preset?: QualityPreset }
interface PortableRunValuesByPlatform {
  browser: { general?: GeneralHost; mouse?: PortableMouse; hands?: PortableHands; render?: PortableRender; plugins?: PluginBlock[] };
  desktop: { general?: GeneralHost & { display?: DisplayChoice }; mouse?: PortableMouse; hands?: PortableHands; debug?: PortableDebug; render?: PortableRender; plugins?: PluginBlock[] };
  headset: { general?: GeneralHeadset; plugins?: PluginBlock[] };
}
type PortableRunValues<P extends RunPlatform = RunPlatform> = PortableRunValuesByPlatform[P];
```

- Browser is monitor-only. `provider:<id>` is a stable logical display identifier; `slot:<id>` is a semantic monitor slot, not a physical monitor name or an index. Both IDs are lowercase `^[a-z][a-z0-9-]{0,47}$`; literals and length limits are checked without discovering hardware. An unbound slot remains stored. PR 3 supplies local slot/provider resolution. Never serialize desktop `plugins.desktop.monitor`, a `desktop:0` option, or an identifier derived from hardware serials, paths or names. Do not copy previous format values even if their meanings overlap.
- `perspective` is positive (`true` means perspective); old `flat` is its inverse. Save the sparse intent, not the forced fullscreen, effective view or fallback input list. Validate input enum membership and uniqueness; canonical order is `mouse, keyboard, hand` or `hand, controller`. Validate `handRay` and `controllerModels` independently of the Headset input list: accept and retain them with Hands off, Controllers off, no inputs, or an omitted input list. An input edit changes only `inputs`; never reject, drop, default-fill or overwrite a hidden choice. Later resolver and field adapters gate the ray on Hands and models on Controllers for visibility and effect, then reuse the saved choices when those inputs return. This follows `test/run-model.test.ts` (Headset edit order) and `test/headset-run-presets-browser.test.ts` (hidden preferences remain saved). Do not wire those adapters to the new store in PR 2.
- Hands references use the named `p-…` ID shape from `src/hand-preset-id.ts`, excluding `default` and `custom` (no separate Default entry or embedded custom profile); absence means no explicit reference. Do not check whether a structurally valid ID still exists or belongs to the public menu inventory here. Browser supports storing Hands intent even when this machine cannot run it. Headset WebXR Hands is the General input/ray, not the desktop tracker profile. Desktop Debug accepts 0–64 IDs using the same shape as `embedded/plugins/debug/browser/presets.mjs` (`^[a-z0-9][a-z0-9-]{0,47}$`, not `none` or `~custom`). Normalize to a lexically sorted distinct set; `[]` is explicit. No overlay switch state, cards, topics or layout content in this payload.
- Mouse uses runtime `CursorStyle` (`auto`, `system`, `ring`, `ring-dot`, `arrow`) and `isCursorScale` (finite 1–5 in 0.1 steps); no separate remembered Dot preference. Render uses the exact runtime `RenderingChoice` keys `antialias`, `ambientOcclusion`, `renderScale` and `quality`, plus sparse `preset` as in `ui/shared/models/render-settings.d.ts`. Validate through `renderingChoiceErrors` and `isQualityPreset`: AA is `auto/off/msaa-2/msaa-4/msaa-8/fxaa/smaa`, AO is `off/half/full`, scale is 0.5–2 in 0.25 steps, and quality/preset is `low/medium/high`. Do not invoke default-filling or patch elision functions. Absent fields represent Inherit; `null`, an app default snapshot and effective values are not persisted. A saved `auto`, `off` or `renderScale:1` is explicit.
- Reject unknown/prototype keys, non-JSON values, wrong nesting and inapplicable platform groups. Never spread unchecked `plugins`, `headset`, `renderingDefaults` or unknown app data into a document. Omit empty object groups and the empty `plugins` list on normalization, but retain meaningful empty arrays (`inputs:[]` and `debug:{layoutIds:[]}`).

### Plugin block and declaration v1

```ts
type PluginScalar = boolean | number | string; // string is an enum token only
interface PluginBlock { owner: string; schema: string; schemaVersion: string; values: Record<string, PluginScalar> }
type PortablePluginField =
  | { type: 'boolean' }
  | { type: 'number'; min: number; max: number; integer?: boolean }
  | { type: 'enum'; options: string[] };
interface PortablePluginDeclaration {
  version: 1; schema: string; schemaVersion: string;
  platforms: RunPlatform[];
  fields: Record<string, PortablePluginField>;
}
```

- Bind declarations to the trusted caller-supplied catalog key (`bundled:<id>` or `workspace:<id>`; ID `^[a-z0-9][a-z0-9._-]{0,63}$`). The raw declaration cannot set `owner`. Exact identity is `(owner, schema, schemaVersion)` within the allowed platform set; duplicates/conflicts must never pick a winner by discovery order. `version:1` is the declaration format; `schemaVersion` is exact `MAJOR.MINOR.PATCH`, each segment 0–9999 with no leading zero except `0`, no ranges or inferred compatibility. Schema IDs, field keys and enum tokens use `^[a-z][a-z0-9-]{0,31}$`. Reject prototype names and private/config keys (secrets, credentials, serials, paths, URLs, transport or binding options); field semantics are an explicit reviewed portable opt-in, not guessed from a scalar. Numeric bounds and admitted values are finite and within ±1,000,000; honor the schema's range and integer flag. Count limits: 16 blocks per payload, 16 fields per block or declaration, 16 enum choices per field; max 2 KiB per block and 8 KiB for the collection (UTF-8 JSON bytes). Lists and fields must be distinct; reserved, path-like, free-text, nested or executable values cannot become opaque records.
- Storage checking needs no registry. Admission returns only exact checked blocks plus bounded diagnostics (`owner-unavailable`, `schema-unavailable`, `platform-mismatch`, `invalid-values`), not a ready-to-execute decision. If the registry is empty or membership changes, retain the checked structural block, without default-filling, trimming its values or treating the entire file as corrupt. Ordinary edits compare against the **same existing record or working-copy platform entry**, not any other record; allow unchanged opaque blocks and explicit removal, but refuse new or modified unadmitted blocks even if they happen to match a library record. Only the revision-bound copy described below can take values from another saved record. Keep stored payloads and admitted plugin output separate. Later runtime/delivery must also check selected owners, local bindings and capabilities and must not project raw stored plugin data.

### Store envelopes, isolation and conflicts

- Workspace: `<workspace>/config/run/portable-presets.json`, `{version:1, generation:<UUID>, lists:{browser:Preset[], desktop:Preset[], headset:Preset[]}}`, with `Preset` as `{id,name,values}`. Each platform list is ordered, has at most 64 entries, generated `r-<UUIDv4>` stable IDs unique in the document, and names unique within the platform (case-sensitive, trimmed printable 1–40 characters). Overwrite is same-platform and values-only; rename, remove and reorder stay in that list. Reorder requires the exact permutation. Limit the document to 256 KiB.
- App: `<workspace>/config/projects/<scope hash>/portable-run-working.json`, `{version:1, generation:<UUID>, appFingerprint:<64 lowercase hex characters>, entries:{browser?:Entry, desktop?:Entry, headset?:Entry}}`; `Entry` is `{values, previousPresetId?}`. Limit to 32 KiB. `previousPresetId` is optional, syntax-checked only, and is not an active selection or a requirement that a record still exist. Use a move-stable catalog scope, not `projectStateKey` or `projectStorageKey`: hash the JSON tuple `["portable-run-working/v1", canonicalCoreRoot, canonicalProjectsRoot, stableCatalogKey]` with SHA-256, first 24 lowercase hex characters. `stableCatalogKey` is `liveId(project.key).toLowerCase()` from an origin-qualified trusted catalog entry: `workspace:demo` and `workspace:archive/demo` agree, but `bundled:demo` is separate. A bundled prepared generation retains the installed entry's catalog key. The key addresses a document but does not prove which app owns it. Check catalog ambiguity and a separate app fingerprint as specified below. Store IO does not discover projects, inspect legacy state, or maintain a move/rekey table. Section moves and archive/restore retain the same document, generation and revision unless the data was written; the selected projects root still isolates independent project repositories. Writes remain in the selected integration workspace.
- Disk uses UTF-8 bounded JSON with a trailing newline; strict v1 envelope keys. Store a fresh random generation per successful write. API `revision` is an opaque SHA-256 token over store identity and exact file bytes (or a distinctly prefixed missing value); include the app fingerprint in the app store identity even when the file is absent. Do not save `revision` to disk. A payload that changes and changes back still has a new generation. A missing file returns version 1 plus revision and empty lists/entries, with no `generation` in the public view and no directory creation. A `clear` working-copy edit removes only that entry and still writes the new envelope so the old revision cannot revive.
- Acquire `wx` on a guarded sibling `.lock` before comparing revisions, refuse an already-held lock, and never unlink another writer's lock. Use the guarded snapshot read below; reject invalid UTF-8/JSON/version/shape. Validate bytes before `wx` temp write, sync/close the temp, then guard and recheck the committed revision before same-directory rename; no unlink-and-retry replacement or copy-over fallback. Clean up from all pre-commit failures. Return the committed snapshot built from the committed bytes; don't perform new fallible state reads after a successful rename. Use 400 for bad edit input, 404 for an absent mutation target, and 409 for stale, busy, corrupt, unsafe or incompatible stored state. Errors may name the operation or neutral field; do not echo user/plugin values. External editors that ignore the lock cannot be made atomic participants: recheck catches intervening byte changes up to the final replace, not after that last check.

### Catalog ambiguity and app ownership

1. Extend `discoverProjectCatalog` to return `ProjectCatalog = { projects: CatalogProject[]; problems: string[]; rejectedCandidates: RejectedProjectCandidate[] }`, where `RejectedProjectCandidate` is `{ origin: ExtensionOrigin; folder: string }`. In the per-project rejection catch, append the discovery origin and lexical `path.basename(project.dir)`, captured from the candidate before admission. Emit one entry per rejected candidate, without resolving or following the rejected path, reading through a junction, or deduplicating by basename. `projects` and `problems` keep their existing admission, order and content; a rejected candidate is never selectable and its identity is not inferred by parsing problem strings. Return the new array even when empty. Callers of the working-copy seam pass the full result for the selected roots, not a filter of runnable apps.
2. The scope factory accepts only a valid, origin-qualified member of `catalog.projects`. Group the accepted/visibly invalid entries and the structured rejected candidates together by origin and case-insensitive folder basename (`project.dir` for workspace, `productDir ?? dir` for bundled; `folder` for rejected candidates). Refuse **every** member of a group containing more than one entry with 409, even the unsuffixed first claim. For two live `demo` folders, `workspace:demo` and `workspace:demo@Next` are ambiguous. If the second app's manifest is a junction, discovery still rejects it and the resulting structured candidate makes the first app ambiguous as well. Refuse normalized-key collisions separately; workspace and bundled remain separate origins.
3. Bind the app store to the original app directory's filesystem identity, not to the location string or manifest bytes. Use guarded bigint `lstat` on that catalog-owned plain directory and hash the JSON tuple `["portable-run-app/v1", devDecimal, inoDecimal, birthtimeNsDecimal]` with SHA-256. Require a usable file identity and a positive, stable creation time; refuse on an unsupported or unprovable directory identity rather than falling back to name or mutable timestamps. Same-volume section/archival renames retain these fields. A bundled app uses the installed source directory, never the prepared generation. Ordinary edits to files in the directory do not change its fingerprint. Moves by copying across volumes, or replacement with a different directory, are not identity-preserving.
4. Persist `appFingerprint` on the first write. Every working-copy read, write, clear, and saved-preset copy checks it before exposing values or replacing the destination. A different app gaining the same catalog key reaches the same document path but gets 409 on a fingerprint mismatch, not the prior data, revision or an empty replacement. Do not rebind, repair, unlink or overwrite that document automatically. Also recheck the checked scope's source directory identity when using the scope and before committing an app write; if the directory moved after scope creation, refresh from the catalog. The scope factory and store use trusted catalog provenance and path containment, not authored IDs or request paths; tracking a legitimate same-volume move never needs a source write.

### Guarded snapshot reads during replacement

Use `assertWritablePath` for workspace containment and a separate strict parent-chain check in the shared file helper: walk the path to the parent from the trusted workspace, checking any existing prefix of a not-yet-created workspace as well. Each existing ancestor must be a plain directory, not a file, symlink, junction or special entry. `assertWritablePath` alone permits a regular file in the chain, and Windows may report `ENOENT` rather than `ENOTDIR` at a leaf behind it. Treat either obstruction as 409. Only an initial `ENOENT` with a freshly checked unobstructed parent chain is empty state; no creation or repair on read. Apply the same ancestor check to both stores before creating directories, taking locks or staging replacements. Leave the obstructing entry untouched. Open the guarded regular single-link file and compare handle `fstat` device/inode to the path stat (use bigint identity). Recheck the guard and regular-file, link and size bounds before reading at most `limit+1` bytes. A legitimate sibling rename can land after `lstat` but before `open`, so a device/inode mismatch between otherwise safe regular files is retriable once: close the handle without reading, then start a completely fresh guard, `lstat`, `open` and `fstat`. Accept only a matching, safe second attempt; derive its revision from the complete bytes actually read. A second mismatch or disappearance after observing a file is 409, not empty state. Refuse unsafe paths, links, unsupported file types, oversized files or corrupt data without using the retry to bypass safety checks. This is a bounded retry for one ordinary replacement, not a promise of success through sustained writes or manual path replacement.

### Windows sharing failures during atomic replacement

A reader holding a normal Windows file handle can briefly block the writer's atomic rename. Retry only a Windows rename failure with `EPERM`, `EACCES` or `EBUSY`, at most 10 attempts including the first, with `15 ms × retry number` delays (675 ms total sleep at most). Keep the applicable writer locks throughout, including both ordered locks for a saved-preset copy. Immediately before **each** attempt, repeat the containment, ancestor and same-owned-temp checks and recheck all expected committed revisions and any app directory binding. Abort on any mismatch or unsafe path rather than retrying it. Use the same validated, synced temp file; never unlink the destination or fall back to copy-over. Other errors and non-Windows failures do not retry. On exhaustion report a conflict, preserve committed data, and clean up only operation-owned locks/temp. `projects.ts` has the same sharing-error budget for manifest writes, but its `replaceFile` helper does not recheck revisions inside the loop; do not reuse it without a per-attempt guard.

### Offline recovery of abandoned writer locks

An ordinary write exception releases only the locks and temporary siblings the operation owns, in `finally`. Process death may leave a lock and a temp file; reads ignore those siblings and use only the last committed document. Lock contention always returns 409 with the exact workspace-relative `.lock` path and a direction to stop workspace writers before recovery. Never steal a lock or infer abandonment from mtime, age, or PID alone. A restart by itself is not proof that another writer is gone.

1. An operator stops every panel, worker and other writer that can access the selected workspace (on all machines sharing it, if applicable), confirms they have exited, and keeps them stopped throughout recovery. If that cannot be confirmed, leave the lock in place.
2. From the canonical selected workspace, verify the reported lock is the exact `.lock` sibling of the new library or app document at the paths above. Verify its parents and the entry are not links and that the lock is a regular, single-link file. Refuse ambiguous paths and do not follow links. Remove only that exact lock file, not the document, a wildcard, or an arbitrary path. A crashed preset copy can leave both its library and app locks; check and remove each exact sibling independently. A leftover temp sibling is inert and not promoted, read, or needed for recovery.
3. Restart the writers, reload the committed snapshots and retry using fresh reads and revisions. Recovery does not repair corrupt documents or reset revisions. PR 2 adds no online unlock endpoint or automatic recovery agent.

### Revision-bound copy from a saved preset

The copy seam accepts a preset ID, Run platform, library revision and destination working-copy revision, **not values** or a caller-provided snapshot. Within the same selected workspace it resolves the preset only in the requested platform's list and structurally validates the committed record through the normal bounded reader. Clone its complete normalized values, including opaque plugin blocks, and set the destination entry's `previousPresetId` to the source ID. If either revision is stale, the source is corrupt, or the ID is missing or belongs to another platform, refuse without replacing the destination. Never read a legacy record or authorize a copy into another platform from an ID match alone.

Take the library lock first and the destination lock second; ordinary edits take only their own lock. Hold both through the destination replacement and release in reverse order on success or caught failure. Recheck both revisions immediately before replacement; this prevents normal library edits or app edits from slipping between the check and commit. A busy second lock must release the first in `finally`. Only the destination document is replaced, so the library bytes and revision do not change and no two-document commit is needed. The copy bypasses exact-schema admission **only for storing the trusted saved values**; it produces no admitted runtime output. PR 3 must still call exact admission, with its separate runtime/delivery checks, before projecting any plugin block.

### Interfaces and follow-on seams

```ts
// portable-run-values.ts; throws on invalid shape or a platform mismatch
export declare function parsePortableRunValues<P extends RunPlatform>(platform: P, raw: unknown): PortableRunValues<P>;

// portable-run-plugins.ts; check declarations supplied by a trusted catalog adapter
export declare function checkPortablePluginDeclaration(owner: string, raw: unknown): Readonly<CheckedPortablePluginDeclaration>;
export declare function portablePluginRegistry(declarations: readonly CheckedPortablePluginDeclaration[]): PortablePluginRegistry;
export declare function admitPortablePluginBlocks(platform: RunPlatform, blocks: readonly PluginBlock[], registry: PortablePluginRegistry):
  { admitted: PluginBlock[]; unavailable: Array<{ owner: string; schema: string; schemaVersion: string; reason: PluginAdmissionReason }> };

// portable-run-store.ts; returned snapshots are detached, no runtime admission implied
export declare function readPortableRunLibrary(core: string, workspace: string): Promise<PortableRunLibrary>;
export declare function mutatePortableRunLibrary<P extends RunPlatform>(core: string, workspace: string, platform: P,
  revision: string, edit: LibraryEdit, registry?: PortablePluginRegistry): Promise<PortableRunLibrary & { createdId?: string }>;
export declare function checkPortableRunAppScope(core: string, projects: string, selected: CatalogProject,
  catalog: ProjectCatalog): Promise<PortableRunAppScope>;
export declare function readPortableRunWorkingCopy(workspace: string, app: PortableRunAppScope): Promise<PortableRunWorkingCopy>;
export declare function writePortableRunWorkingCopy<P extends RunPlatform>(workspace: string, app: PortableRunAppScope,
  platform: P, revision: string, edit: WorkingEdit, registry?: PortablePluginRegistry): Promise<PortableRunWorkingCopy>;
export declare function copyPortableRunPresetToWorkingCopy<P extends RunPlatform>(workspace: string,
  app: PortableRunAppScope, platform: P,
  source: { presetId: string; libraryRevision: string }, workingRevision: string): Promise<PortableRunWorkingCopy>;
```

`PortableRunAppScope` is an opaque checked value holding the canonical roots, stable key, trusted current source location and app fingerprint. The future caller supplies the full current catalog result for the selected roots, including `rejectedCandidates`, and the selected `CatalogProject` from `catalog.projects`. The factory checks membership, folder-group and key uniqueness, and captures the guarded filesystem fingerprint. Refresh the scope from the catalog when a project is moved or restored; its address and fingerprint stay the same. `PortableRunLibrary` is `{version:1, revision, lists}` and `PortableRunWorkingCopy` is `{version:1, revision, entries}` with the same platform-keyed values as on disk and no generation field. `LibraryEdit` is a discriminated `action` union: `add {name,values}`, `overwrite {id,values}`, `rename {id,name}`, `delete {id}`, `reorder {order}`. `WorkingEdit` is `write {values,previousPresetId?}` or `clear`; edit values are `unknown` until parsed. An omitted registry is empty and cannot approve new plugin values. Pure parse/admission interfaces do not read disk. The copy is a separate entry point; no caller flag or trusted-values overload on ordinary edits.

- **PR 3:** read the working copy and current-platform list as versioned inputs to a later job-admission adapter. Use the existing resolver for projection, not the old preset reader for fallback. Separately bind display/monitor identities, check installed capabilities, and resolve Hands/Debug references without mutating these snapshots; call exact plugin admission and check runtime/delivery policy before any projection. Keep Build/Publish identities and Dev server outside these documents. A revision-bound job snapshot and the legacy cutover are not implemented here.
- **PR 4:** use the revision-bound copy to apply a named preset's values, not its platform; use ordinary working-copy writes for direct edits and library mutations for explicit Save. Use normalized `values` for equality, then previous ID as a hint and list order for ties; no forced/unavailable observations in the match. Compute defaults outside the store and write only the active copy on reset. Use stable IDs/revisions for conflicts and later Debug cleanup. Draft, live and app-owned settings are outside these APIs.

## Risks / Trade-offs

- Accidentally importing the old source of truth → use new paths and codecs; fixture checks show old files and unrelated state remain byte-identical while new stores start empty.
- Unavailable values being silently lost or used as runtime input → existing `run-presets-state.ts` validates available owners on read and broadly keeps unknown records; copy neither behavior. Validate strictly without discovery first, then test exact owner/version admission separately, including unrelated edits with the owner gone.
- Storing the wrong intent → `runSnapshot` includes effective/default/forced layers and `patchRenderIntent` can remove a choice equal to an inherited value. Neither is the portable parser. Reuse only shape/value validators. Legacy Hands helpers accept `default`/`custom` and fall back at runtime; exclude the sentinels and do not call the resolver in storage.
- App relocation → `projectStateKey(core,p)` hashes `p.dir`, while `moveProject` replaces the section directory and `discoverArchived` prefixes the ID with `archive/`. Use the live-normalized origin-qualified catalog key within the canonical roots for the address, but use the directory fingerprint for ownership. Real discovery suffixes later duplicate names with `@section` or rejects a candidate with a linked manifest, so key uniqueness and an admitted-only list are both insufficient. Test duplicate live folders and key reassignment as well as move, edit, move-back and archive/restore without a rekey or app materialization.
- Stale or interrupted writes leaving partial state → use inert fixtures for competing/stale writers, external changes, corrupt input and a failure before replacement; check committed bytes and owned-file cleanup. Pin replacement specifically between `lstat` and `open` and test both the bounded retry and fail-closed paths.

## Migration Plan

Land the dormant stores and codecs with no startup writes, old-file retirement or user-visible change. PR 3 uses the read/admission seams for revision-bound Run, Publish, Build and Export, resolves local bindings and Hands/Debug references, and retires only the superseded data. PR 4 uses the scoped edit APIs for matching, save/reset and the menu/Settings behavior; reference cleanup on Debug deletion remains cutover/UI work. Before cutover, reverting this PR needs no legacy data rewrite and has no effect on existing runs or artifacts.
