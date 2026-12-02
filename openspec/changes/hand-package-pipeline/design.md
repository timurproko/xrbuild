# Design

## Context

Baseline is main `0db6b78b432e47a7131a1704b39b1a4b5f2447d7`, including #108's existing missing-payload diagnostic. PR #107 at `af8ba3634063f9e30780a93efcbffa3057598157` is a plan only. Reuse its resolve/stage/supervise approach and repair its overly broad provenance assumption. Recommend maintainer closure of #107 as superseded; never modify it here.

The owner's latest decision supersedes both previous execution-mode proposals: **CPU mesh packages only; non-CPU presets are unbuildable; no projection, additional execution generation, destination accelerator probing or execution fallback feature.** The Hands preset pill remains exactly as it is today. Only Build's disabled state and explanatory tooltip change. Run and Publish do not consult packageability policy.

Existing code already resolves checked mesh receipts, v2 payloads and frozen provider/profile/config, generates an offline manifest, and supervises contained optional mesh execution. Source staging reuses `prepareDelivery`, but currently drops the built app and requires a source rebuild. Source leak checks do not permit renamed branded binaries. The packaged host currently spends its preparation allowance hashing runtime files and uses vector membership searches. Private evidence found an obsolete tracker include list and a station target that loses config and filters required runtime files. None of those facts establishes real runtime acceptance.

## Goals / Non-Goals

Goals: a complete skeleton plus selected supported CPU mesh across embedded Desktop, station and native Desktop export; no author workspace/network/ambient interpreter/native toolchain for execution; one verified hand closure reused across targets; deterministic explanations and bounded failure. The roughly 1.2 GB interpreter-based runtime is acceptable; measure rather than trim.

Non-goals: non-CPU mesh packaging, settings projection, accelerator package generations/probes/fallback, new algorithms, provider fallback, portable correction implementation, remote-origin mesh credentials, driver/device auto-install, exporting private source/history or implementing first-run user-model provisioning in C1. CPU mesh does not remove a tracker's independent device/driver/accelerator/calibration requirements.

## Decisions

### 1. Immutable actual-use snapshot and data-only prerequisites

Freeze app inputs, effective provider, resolved preset identity/revision/profile, mesh choice/on-off/settings, correction, target context and Embed once. Use committed saved values, not live overrides; never rewrite presets during Build. Keep existing first/unset/legacy preset resolution.

A bounded versioned source-root `xrb-delivery.json` references existing v2 payload manifests. Owner-qualified nodes declare payload/runtime/notice/external kinds, dependency and notice edges, supported contexts and bounded exact predicates over use and declared provider settings. No plugin code, expression evaluator, installer, PATH discovery or integration identity branch executes during resolution.

Validate versions, IDs/owners, cycles and bounds before walking selected files. Stable dependency order checks presence, preparation, receipt/pin integrity, explicit distribution approval, notices and portability. Unselected payload storage is never inspected or required. Deduplicate only identical destinations with agreeing owner/purpose/bytes; conflicts name both nodes. Capture manifests and recheck payload membership/hashes through staging, rejecting changes instead of adopting another snapshot.

Required portable selected rig calibration/config is frozen as a payload; missing/incompatible calibration blocks delivery rather than using ambient author state. Physical camera/driver/accelerator requirements are external destination prerequisites, not files that core pretends to certify on the recipient. A different physical rig still needs explicit calibration.

Compatibility adapters retain existing v2 inventories and legacy warnings/ordinary safety rules. Legacy source-contained programs never gain receipt privileges. Selected real meshes must declare packageability; an unknown or unsupported policy fails clearly. Preserve #108's missing-payload diagnostic and test rather than replacing it with a generic filesystem error.

### 2. Generic CPU packageability policy and unchanged presets

An optional versioned `handMesh.packagePolicy` explicitly attests CPU package execution. A fixed CPU processor declares version 1 without a selector. A selectable processor declares an execution setting and the schema-valid values that execute on CPU; the core compares validated settings against this plugin-owned list, never assumes a setting named device or particular plugin names. Unknown/missing policy means package support is not established, not inferred from installed runtime folders. Invalid settings/schema versions require review.

A policy can supply a contained inventoried package launch descriptor (program/cwd/arguments), allowing a portable boot or isolated native engine subtree without changing the saved development declaration. Validate launch paths and arguments against exact staged membership; no ambient executable or absolute author path. Resolve only the declared CPU generation. Non-CPU selection fails; it is never rewritten to CPU. Saved preset bytes/revision, live settings and Run/Publish semantics stay unchanged.

The selected layer's passive packageability answer is shared by the UI and resolver. The unsupported-mode message is:

> Hand mesh is not supported in packages unless it runs on CPU. Change the preset's mesh to CPU or choose another preset.

Build is disabled before clicking and its tooltip shows that reason. The status pill beside Hands Preset is not changed: no new pill, state or label. While package support is not yet known, Build remains disabled with checking guidance; stale/failed support reads cannot produce a permissive answer. Scope the answer to committed preset/revision, not live run settings. Update it on preset/settings/Embed changes without changing Run/Publish actions. Keep an accessible tooltip wrapper for disabled controls.

Provisional correction and Embed checks are separate functions/messages, not baked into graph traversal. Use the same disabled-Build/tooltip pattern, keeping the pill unchanged. Pipeline checks remain authoritative and use identical messages if requests bypass the UI.

### 3. Context behavior

| Actual use | Result |
| --- | --- |
| No Hand | No hand provider/model/correction/mesh/supervisor closure regardless of an unused preset; unrelated roles remain. |
| Hand, mesh None/off | Selected skeleton provider/models/config/calibration/libraries/notices and frozen profile; no mesh runtime/models/service/supervisor. |
| Hand, supported CPU mesh, Embed on | Provider plus complete CPU mesh closure and supervisor. No optional execution generation. |
| Hand, non-CPU mesh | Disable Build with the CPU guidance and refuse in the pipeline; do not alter the preset. |
| Embed off, enabled mesh | Provisional refusal: enable Embed or explicitly select mesh None/off; no large unused runtime or remote-origin gateway. |
| Embed off, mesh None/off | Existing published-address requirement/online behavior; no offline app guarantee. |
| Enabled correction on Hand package/native export | Provisional refusal naming the correction and asking for explicit correction Off; do not claim the tested corrected pipeline was packaged. |
| Correction Off/disabled | Ordinary frozen adjustments/filtering/prediction/profile; no correction module/descriptor/credential. |
| Preview/web publication | Existing native mesh/correction exclusions; packageability does not block Run/Publish. |

Desktop-native export is an embedded native context independent of saved package Embed. Target-role projection is allowed only through declared capabilities while preserving hand provider/profile/mesh. Unsupported Desktop projection is refused, not guessed.

### 4. Receipt-backed operational-name exception

Separate operational source/header/library/test/build/config filename bans from non-negotiable safety/secret rules. Only a resolver-minted capability from a complete checked prepared-generation receipt grants operational-name relief to exact verified files. Bind owner/generation, receipt/declaration/source identities, source membership/hashes and destination mappings. `from: runtime`, a filename prefix or a plugin boolean cannot forge that proof. Do not serialize it or author receipts into output.

Require explicit approval and checked notice coverage. Plugin-source portable boots and ordinary dependencies keep full filename restrictions. Recheck proof and bytes through copy and native source mapping; renaming cannot launder privileges. Always refuse dot-segments/files/directories, credentials, private keys/certificates/keystores, author receipts/settings, reserved/unsafe paths, traversal, alternate streams, trailing dots/spaces, case collisions, symlink/junction/reparse/hardlink/special files and containment escapes. This does not change already-supported hidden app-source dependency exports.

Exact inventory and hashes are consistency checks, not licensing or secret-value certification. Author-path/non-app marker scanning is never waived. Any unavoidable upstream-byte exception needs a separately reviewed exact path/hash/marker/reason binding; no directory-wide or author-path waiver. Explicitly exclude the author receipt; other prohibited selected files fail rather than disappear silently.

### 5. Decision and size reporting

Record included/excluded/blocked/external prerequisite IDs/labels, reason chains, generation/digest, counts and measured logical bytes. Show deduplicated totals, CPU runtime contributions and exclusions. Unvisited excluded inventory size is unknown, not invented; shipped bytes are zero. Missing requirements name owner, dependent feature, failed condition and explicit preparation/rebuild action before target entry; preserve old output.

The job view carries detail and the log a short summary. A neutral closure summary records safe identities/digests/counts/bytes, no source paths, receipts, credentials or unused settings. The target consumes the same verified tree instead of rescanning. Stream large work with bounded cancellation/progress. Distinguish stage logical bytes, actual archive bytes, extracted/installed bytes, peak staging/output/cache disk and timings. Report unavailable measurements honestly. Historical 1.2 GB/file counts are estimates, not current measurements; actual runtime sizes require private prepared files, not present here.

### 6. Mandatory separate core consumer step C2

C1 does not claim C2 implemented:

- Preserve complete config, not roles alone: provider settings, skeleton profile, mesh descriptor/CPU settings and supported auxiliary config. Targets only map inventoried files, never filter/rescan prerequisites.
- Reconcile final archives and reconstructed install trees against expected path/SHA-256 mapping, detecting dropped config/runtime `.lib`, duplicates/extras/changes before publication. A target receipt alone is not proof; recheck immutable inputs on success/failure.
- Native export needs genuinely neutral host/supervisor/provider binaries, PE imports/exports/runtime strings and generated manifests/config. Provide neutral-build artifacts/variants; never filename-only renames, string patching, source leak waivers or private source export.
- Include the frozen built app and native offline Windows launcher without Node/pnpm/Python/compiler. Editable source rebuild remains an explicit separate Node/pnpm/registry workflow in a writable copy; browser-only exports remain source workflows. Do not run native payloads through app-source test pruning.
- Separate bounded asynchronous cancellable Verifying from processor Preparing. Full exact-membership/hashes must finish before execution; use set/map rather than quadratic vector membership. Start plugin preparation allowance after hashing, keep a separate finite verification deadline and existing consumer/epoch/cleanup protections. Cover the current 30-second preconnection watchdog; progress renews no deadline.
- Measure cold antivirus/local-disk timing for the full CPU runtime before choosing the finite verification bound/margin. Stress actual counts against 32,768-file/manifest limits, streaming memory, 64-bit sizes, archive/target limits, cancellation and free/peak disk. Raise a legitimate bounded limit only with tests, never truncate or exempt checks. Station hashed-container extraction still validates SHA-256 install paths even if its native format uses MD5.
- Keep standalone verified embedded launch recognition and ephemeral app-local credentials; no remote pages/ambient workspace. Stop/crash/owner loss terminate the full owned tree. Optional startup failure remains honest skeleton-only behavior, not a new execution-mode fallback.

## Delivery sequence / migration

C1 is approved for implementation; later steps have separate changes/PRs. No private changes are made here.

| Step | Delivered boundary | Dependencies |
| --- | --- | --- |
| C1 — this PR | Generic graph/use checks, CPU packageability and disabled-Build tooltip, verified runtime provenance, staging integration and measured decision summaries, focused tests/docs | Existing generic pipeline; private notice/hardware questions do not block core fixtures. |
| C2 | Consumer/output reconciliation, neutral native artifacts/export with built-app offline launch, bounded verification/preparation | C1; own target/source/startup spec deltas and real Windows native tests. |
| D1 — separate small core UI PR, not C1 | Shared compact prerequisite-dialog template extracted from the existing setup dialog, with token spacing and file-row actions | Independent of runtime work; packaged P3 reuses the same neutral authored view through a local transport adapter. Planned title: style(panel): share compact prerequisite dialog. |
| P0, private | Consistent notices and distribution scope | Interpreter/tracker/engine terms review. Licensed models are supplied by each machine's user under their own account; never distributed or included as derived data. Engine/reference distribution permission still needs confirmation. |
| P1, private | Real tracker v2 manifest, profile-selected models/config/calibration/libraries/notices and neutral variant | C1/C2/P0; remove old absolute includes/fallback paths; declare physical driver/device/calibration requirements. |
| P2, private | Full interpreter-based CPU runtime, portable imports/settings/boot/user cache, CPU packageability policy/notices | C1/C2/P0; real tracking acceptance also P1. No trimming. |
| P3, private | Native CPU engine-only package, optional first-run per-user model provisioning and native conversion | C1/C2 plus a separate generic user-supplied-prerequisite core extension; models/derived data never ship. User-owned models are validated and reused across apps. Absent models never block app start: skeleton-only and Skip are supported. Station provisionally uses operator setup once with no audience dialog. |
| P4, private | Station verified-tree contract, full config/runtime preservation, reviewed provisioned tool operations and archive/install reconciliation | C2 plus P1–P3 as legally applicable; no `.lib` stripping, private include discovery or raw unrestricted subprocesses. |
| A1 | Combined relocated/offline/read-only/different-user evidence and measured release record | Exact core/private revisions/digests; real tracker/processor and owner Station acceptance. Engine-only packages prove no model data ships and each user's optional model store is independently provisioned. |

Private concrete paths/remaining wording are in the task report, outside public core.

### Private runtime work that must not be reduced to a new boot

Interpreter runtime: ship production relay/worker, loader, adapter/fitter, observations/protocol/pipes, warmup fixtures/baseline constants and skinning/import closure. Cold real preparation catches conditional imports. Package settings read neutral bounded metadata generated consistently from schema, not copied build-tool declarations. Portable boot resolves only relative interpreter/service/assets paths, never author receipts/source. Fix both parent spawner and worker cache paths: per-user generation-scoped kernel/model-hub/numerical/temp caches before import and child-only offline/bytecode environment. No install writes, ambient interpreter/compiler, implicit downloads or author cache. Prove required CPU kernel work uses bundled runtime components.

Native runtime: package the native CPU engine only, with its approved code/notices, never original models, converted JSON, reference vertices or other model-derived data. Keep exact engine inventory separate from the per-user model store and outer mesh metadata. Its current verifier rejects all extra root files; adapt it to explicit separate verified engine/model roots, never arbitrary ignored extras. Confirm rights for the adapted reference implementation compiled into the engine; model redistribution approval is not needed because no model data ships.

Notices: replace interpreter download-only packaging contradictions after exact component review. Include interpreter/wheel/binary/model and transitive notices (including bundled terms even in CPU wheels), plus tracker/native static dependencies. The native integration notice states: models are supplied by each machine's user under their own model account and licence; packages contain no models or model-derived data. Earlier model-redistribution and machine-only wording is withdrawn. Adapted reference implementation distribution remains a separate owner confirmation; do not infer it from engine compilation or model ownership.

### Follow-on generic user-supplied prerequisite contract (P3, not C1)

Introduce a separately versioned declaration for an optional first-run user-supplied prerequisite, distinct from a distributed payload. It names a contained packaged trusted converter/validator, bounded accepted input schema/version, per-user reusable store identity, engine/asset compatibility and an optional capability state. Core never recognizes model/product names, interprets arbitrary commands or bundles the requested files. C1 does not accept or implement this future kind; declarations needing it require the later compatible core rather than pretending models were staged.

At launch, inspect a neutral shared per-user app-data/preferences store, never the build tool's user directory and never a build-tool-named path or message. The owner has fixed the concrete store name in the private handoff; it sits directly below local application data with no extra parent folder and is shared by compatible packaged apps under that user's account. Validate exact membership, regular/unlinked contained paths, bounded shapes/types/counts, engine/model/converter version compatibility and stored file hashes before activation. Extend explicit author-side setup to provision/validate this neutral store too (or explicitly migrate an already prepared store during setup), so the author's existing installation runs without a second prompt. Packaged apps must not scan the author-tool workspace or follow its receipt/source paths. Treat invalid/changed/incomplete data as unavailable, never execute unchecked files. Reuse verified user data across all compatible apps; recheck on subsequent launches, and prompt again only for unavailable/incompatible data, not for each app.

For Desktop, absent models leave the app running skeleton-only immediately. Reuse the existing Install prerequisites view from `packages/control-panel/ui/hands-mesh-setup.js` (`openMeshSetup`) via the shared template in D1, not a lookalike or a copied panel service. Keep its title, idle/running/success/error icon states, copyable details/log block, licence-archive file row with Choose file and chosen name/size, Install, Cancel while running and corner X. The private handoff gives the exact licensed-archive row label. Closing with X means skeleton-only for this launch and asks again at the next launch if the neutral store is still absent. Skip/Cancel/failure never block app start; X hides rather than claims setup success. A conversion already running can finish safely in the background without forcing mesh onto the dismissed launch. On explicit Install, validate the user's originals, convert locally, atomically publish a complete per-user versioned store, then activate optional mesh only if still admitted by the current launch. Cancel/Skip/failure preserves skeleton input and existing good stores. No credentials, original uploads, model bytes, reference vertices or converted data enter archives, telemetry or job reports.

Choose a **packaged native converter**, not target Python or implicit download, to support users' original files on clean machines. Port only the audited supported original-file version and numeric conversion subset. For archive/pickle-based inputs, use a bounded data-only decoder with explicit opcode/type/shape allowlists; never execute pickle constructors or arbitrary object code. Reject traversal/links, bombs, duplicate/case-colliding entries, unsupported dtypes/opcodes/versions and non-finite/out-of-bounds arrays. A private implementation must compare both hands against the existing setup converter on authorized fixtures and adversarial inputs. Store a converter-version/input digest and complete output inventory in a portable per-user receipt. A hash proves integrity, not account/licence rights; the user supplies their own licensed inputs.

Cost: this adds a new native conversion/validation surface and maintenance/security/parity tests, not a cheap boot edit; budget roughly 4–8 engineering days for an audited version subset plus clean-machine acceptance, contingent on implementation rights and actual input formats. Measure converter binary size, local conversion time/peak memory/disk and store size; no current byte/time result is claimed. Accepting only an XR Build-prepared folder would be cheaper but would not meet original-file provisioning on a machine without Python, so it is not the selected approach.

Station's provisional default is operator provisioning once during Station setup into the runtime account's neutral per-user app-data store; the audience never sees a chooser/dialog. If absent or invalid, every audience app still starts skeleton-only, with operator diagnostics and no forced setup. Skip is allowed on all targets and no missing-model condition refuses app start. Final Station file-transfer/setup integration remains the owner's operational decision. This entire first-run contract/converter is later core/private work and must not be smuggled into C1.

### D1 shared dialog-template follow-up (separate small core UI PR)

Read-only reference mock: the coordinator's prerequisite-dialog reference; do not copy its page chrome, remote fonts or one-off CSS. Change the shared template used by the panel's own `openMeshSetup` and the future packaged view so they stay identical. Use one consistent approximately 16px design-system gap (the existing shared gap token, not per-element hard-coded margins) between header, details/log and file row; remove the large margins above/below details. Make the details block content-sized with token-based bounded overflow, not a tall fixed empty log. Install sits on the Choose file row, right-aligned; Cancel takes that position while installing. Both labels remain centred like other action buttons. In the done state hide the entire file row, including its label, Choose file and actions: only header, copyable details and corner X remain. Preserve keyboard/focus/file-picker/copy/status/corner-X semantics and responsive wrapping. Test idle/no file, chosen file, running/cancel, success, failure and short/long logs in both themes.

Extract a single neutral authored view and style/token contract with injected icons/file/setup transport. The panel retains its adapter for jobs/upload endpoints; packaged apps use a local host adapter and audited neutral assets, never panel API routes, build-tool names/text/paths, workspace access, external fonts or a forked template. Retain the current file-size/name display and accessibility. D1 is planned as its own small core PR before P3, not part of C1 and not already opened or implemented.

## Acceptance

C1 fixtures cover graph schema/cycles/owners/bounds, concrete provider models/config/calibration/notices, missing/stale/changed/unapproved/nonportable failures, None/off/no-Hand exclusions, declared CPU settings, non-CPU refusal with identical UI/pipeline message, unchanged preset, unchanged Hands pill and Run/Publish, correction/Embed provisional refusals, spoofed provenance/links/secret/dot/author-path/marker negatives and decision/size redaction/cancellation.

C2 fixtures cover Desktop/archive extraction, station-format install-tree reconstruction, source config/neutral-path mapping and deliberately lost `.lib`/config. Native Windows tests cover cold verification/preparation, connection/watchdog races, cancellation, tamper, Stop/crash/owner loss and no orphan processes; skipped CI is not a native pass.

Real CPU processors can run both hands and quality levels from captured/synthetic canonical poses without cameras when licensed assets are provisioned. That proves imports/kernel/engine preparation and inventory, not acquisition/spatial accuracy. A calibrated tracker rig and real Station are required for acquisition, left/right skeleton/mesh/interaction/motion, install/launcher/restart acceptance. For engine-only packages, clean-machine tests must prove skeleton-only startup/Skip with no models, local user provisioning and reuse by another app without prompting again.

For permitted Desktop/Station/native-export outputs, relocate to another path/user (spaces/non-ASCII), deny install writes/network/author workspace/runtime, clear user caches and remove ambient interpreter/native/JavaScript build tools for the default included-app launch. Only declared user cache/temp/state may change; runtime/built-app hashes stay fixed. Repeat cold/warm, both hands concurrently/separately and loss/reacquisition/termination. User model storage is per-user: another user provisions their own licensed models rather than reading another user's files. Record CPU file counts/bytes, app+host+provider+mesh/notices totals, actual archive/install/peak disk and phase times. Unknown hardware/size evidence is pending, not pass.

## Risks / rollback

Full-runtime I/O/antivirus cost needs streaming, linear membership and measured finite deadlines, not trimming/check weakening. Forged receipt claims need non-serializable resolver provenance and exact input rechecks. Receipts do not settle licensing or secrets. Partial cross-repository rollout must fail closed with migration guidance and preserve old outputs/presets. A refused non-CPU preset remains usable for Run/Publish. Provisional correction/Embed defaults stay isolated so the owner can change them independently.

## Open questions for the owner

1. May the adapted reference implementation compiled into the native engine and proposed native converter be distributed, and what exact attribution/terms apply? Model ownership does not settle implementation rights; no model redistribution permission is required.
2. Which operator file-transfer/setup surface should provision the Station runtime account's confirmed neutral store? Operator-once setup with no audience dialog is provisional; missing models always allow skeleton-only startup and Skip.
3. Who supplies/signs off calibrated rig/Station acceptance and supported destination CPU/disk/driver baseline for cold-start measurements? Hardware acceptance remains pending.
