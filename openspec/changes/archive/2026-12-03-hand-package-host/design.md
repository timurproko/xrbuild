# Design

## Context

Baseline is main `08f66fa` (#109). See proposal.md for motivation and the archived `2026-12-02-hand-package-pipeline` design for C1/C2/private acceptance boundaries.

Observed implementation:

- `resolvePackagerInputs` freezes effective settings and `stageResolvedInputs` writes checked `config.json`, including a mesh reference. Its returned `selection` is rebuilt from roles only, while `config` separately retains the complete portable snapshot. Modern targets get both; a target can mistakenly serialize roles instead of config.
- Desktop already reads full staged config and writes it beside the host. Preserve that behavior rather than claiming it currently discards settings. It fingerprints its pre-ZIP folder but does not independently reconcile the final ZIP against closure paths.
- `buildDelivery` verifies immutable inputs after target success/failure, but only measures a returned output file. Input immutability is not evidence that a container preserved every required file.
- The public web target already checks final signed asset bytes. Preserve that lane; do not replace it with a weaker generic receipt.
- `PackagedMesh::start` returns a gateway before a background thread hashes the runtime, but labels the whole interval Preparing. `watchLoop` charges it to the processor allowance and also has an independent 30-second initial-consumer watchdog. Membership uses repeated vector searches.
- Runtime state validation currently admits only Preparing/Ready/Failed/Stopped. Unconditionally emitting a new state would break older clients.
- Native mesh startup/admission remains local-app-only in `main.cpp` and `packaged_mesh.cpp`. This change does not remove that restriction or imply that staged online bytes already execute mesh.

## Goals / Non-Goals

**Goals:** preserve the complete portable snapshot to installed native consumption; prove mapped closure paths/hashes from actual output bytes; isolate inventory I/O from processor preparation while preserving existing lifetime fences.

**Non-goals:** neutral artifact build variants, offline built-app export launch, published-page admission/transport, UI styles/dialogs, private target migration, first-run user data, tracking changes, GPU payloads, runtime trimming, weakened name/leak gates or hardware acceptance by inference.

## Decisions

### 1. One authoritative portable configuration

Use staged `config.json` bytes as the portable configuration authority. Derive a deeply frozen complete config value from the same checked snapshot for target metadata; keep role selection only for role decisions. Include skeleton profile, provider settings, mesh reference and supported debug metadata. Live profile envelopes, credentials and author paths remain excluded by existing portability rules.

A target maps the config file to its installed config name without reconstructing a smaller JSON object. Provider/profile/mesh settings remain coupled to their inventoried assets and manifest. Snapshot mutations fail rather than adopting author state. Online launch metadata is frozen during staging, not patched by the target. Embed only excludes local app-content destinations; it never excludes the hand closure. Native source mapping preserves the same config; changing its default launcher waits for C2b.

Alternative rejected: extending roles with miscellaneous settings and letting each target serialize it. That creates two authorities and repeats the existing loss risk.

### 2. Expected installed inventory precedes format execution

Introduce a versioned hosted-artifact plan in the shared delivery boundary. It maps verified staged paths to installed relative paths and carries expected SHA-256 from the closure, not hashes supplied by target build results. Coverage must account for every required runtime/provider/config/mesh/notice file. Only explicit app-content exclusions for online mode and supported source-only input boundaries are allowed. Collision/escape checks apply to both sides of each mapping.

Target-specific wrapper files have deterministic declared destinations and expected bytes/hashes from reviewed metadata generation. There is no prefix-wide extra-file allowance. Required operational runtime files, including `.lib` and test/build-named files admitted by C1 provenance, cannot be filtered again. Keep author receipts and forbidden content out as before.

For Desktop, map `runtime/*` to root, retain `plugins/*` and local `app/*`, and map staged config to the existing host config path. Later neutral filenames change in C2b with their own audited artifacts. This step does not launder branded native bytes by renaming.

Alternative rejected: compare the output only to a target-generated file list. A faulty target could omit the same file from both lists.

### 3. Reconstruct actual final bytes before publication

Register a trusted format inspector with the packager's reviewed adapter before build, not a build-supplied callback or success receipt. The pipeline provides a fresh quarantine output generation; the target and its fixed prepared tools write there. Read back the completed artifact, reconstruct its installed namespace, stream each member through SHA-256 and compare exact membership against the expected plan. Only then publish the same verified artifact bytes with exclusive atomic publication; reject replacement/tampering between inspection and publication. Existing versions and foreign files are never removed.

The ZIP inspector checks paths, duplicate/case collisions, sizes, compression bounds, malformed records and unsupported features before accepting members. Reuse/audit existing public final-asset verification primitives where applicable instead of inventing an unbounded extractor. ZIP64 and maximum sizes must be explicitly supported with tests or refused actionably; no truncation or silently accepted unsupported archive. Avoid extracting a second full runtime when streamed readback suffices.

A generic reconstruction interface also supports formats that separate destination-path metadata from hash-named content. A neutral station-style fixture supplies records plus content blobs; reconstruct installed names and compare SHA-256 of actual blobs, independent of any format-native weaker digest. The private implementation is not present or edited; its adapter migration and real installation remain separate work. The core cannot certify an arbitrary target from a claim that its install method succeeded.

A hosted Hand target lacking complete config preservation or reconstruction refuses before its build with migration guidance. Preserve non-Hand legacy compatibility and existing web-target integrity checks. This is an intentional fail-closed change for incomplete Hand adapters, not permission to break valid built-in/non-Hand consumers. Document the versioned extension and fixture for downstream migration.

Alternative rejected: publish first, then inspect the output, or trust a pre-archive folder fingerprint. Neither preserves the promised output boundary.

### 4. Separate verification, processor and consumer clocks

Use internal lifecycle `Verifying -> Preparing -> Ready`, with terminal Failed/Stopped. A dedicated verification worker performs exact case-aware/collision-safe membership and SHA-256 for all runtime files and the supervisor, retaining regular/unlinked containment checks. Replace quadratic vector membership with an indexed set/map. Stream files in bounded chunks using overflow-safe byte counters and cancellation/deadline checks during hashing and directory enumeration.

Set a fixed finite core verification allowance from measured cold local-disk/antivirus runs of the full CPU inventory, with an explicit documented margin and a hard ceiling of five minutes. Do not select the value by reusing the plugin's preparation timeout or by counting progress as deadline renewal. If measured supported-machine behavior cannot fit that ceiling, stop and revise the bound with evidence instead of shipping an unlimited or truncated verifier. Synthetic roughly 1.2 GB data can test I/O/limits but is not evidence of real interpreter imports or legal distribution.

Start the processor preparation clock only after successful verification, at contained supervisor launch; acknowledge Ready only under the existing identity/settings/capability checks. No process starts before verification succeeds. Worker completions require the active launch generation and phase under the lifecycle lock, so Stop/failure/owner retirement cannot race into a late spawn or overwrite a terminal status. Ensure cancellation reaches blocking I/O/worker joins within the documented stop bound.

Keep the 30-second initial-consumer allowance independent from both phases, and preserve the two-second admitted-consumer/frame bounds. An active connected consumer can stay Verifying beyond its processor allowance without resetting any deadline. No consumer within 30 seconds or expired admitted heartbeat still retires verification; separating budgets must not let an unowned verifier later launch a processor. Cover connected long-verification and absent-consumer cases separately.

Alternative rejected: increase Preparing to accommodate hashing, skip hashes on warm runs, renew watchdogs with progress or defer verification until after spawn.

### 5. Compatible state reporting, no UI redesign

Negotiate verification reporting as a consumer-only state capability, separate from processor declarations/capabilities. Current SDK clients request `verification-phase-v1` through an optional state-capability field; a capable host echoes negotiated support and emits Verifying only to those clients. Old clients receive their compatible non-ready Preparing vocabulary while internal clocks remain separate. New clients still accept old hosts that ignore the optional field. Do not add a processor capability or change provider/HANDS layouts for a host-local phase.

Update runtime state validation and status text to recognize negotiated Verifying without claiming applied/drawing state. Panel-owned lifecycle behavior and existing Hands pill, styles and dialogs remain unchanged. Preserve skeleton/gesture bytes, pose-age/epoch fences, retained geometry policy and cooperative/forced owned-tree cleanup.

### 6. Evidence boundaries

Focused regressions cover complete config in Desktop and modern/legacy target fixtures, both Embed values, None/off/no-Hand exclusions, authoritative config/hash equality and unchanged source-native mapping. Artifact tests read real ZIP bytes and adversarial reconstructed containers, including missing `.lib`, changed model/config, duplicates, unsafe mappings, source mutation, stale hashes, output tamper, cancellation and old-version preservation. Retain the public final-signed-asset lane.

Native tests must rebuild the touched code and exercise long verification using deterministic injected clock/I/O seams, full processor allowance after verification, initial/active consumer expiry, cancellation at phase transition, tamper, progress timeout, malformed metadata, Stop/crash/owner loss and no descendants after cleanup. Timing seams remain test-only, never package-configurable bypasses. Exercise current/older SDK negotiation and never infer a native pass from a skipped lane.

Record real file counts/bytes, verification and preparation times, peak working memory/disk and measured archive/reconstructed logical install sizes; mark unavailable hardware/runtime evidence explicitly. Retain full roughly 1.2 GB CPU inventories; stress 32,768 members, 8 MiB manifest and format limits, with negative boundary cases. Synthetic size tests do not establish tracker/mesh quality or real station installation.

The known failing isolated live SDK browser check on main is not repaired here. Shared mesh state validation/client code is adjacent to that lane, so implementation must report that overlap and distinguish its baseline failure from new verification/state regressions. Do not weaken its interaction assertions.

## Migration Plan

1. C2a (this change) introduces full-config preservation, final hosted Hand artifact verification and bounded native Verifying; incomplete Hand format adapters fail with update guidance.
2. C2b separately supplies genuinely neutral host/supervisor/provider/ABI/config artifacts, removes packaged end-user build-tool names, and includes the built app plus default offline native Desktop export launcher. Editable source rebuild remains an explicit separate tool-dependent operation in a writable copy.
3. C2c separately enables mesh for the package's canonical published HTTPS app. Freeze exact origin/app route, admit only the owning top frame, bind ephemeral credentials to host/page/route/consumer epoch, revoke before foreign navigation/redirect and reject same-origin other-app paths/frames/reuse. Never put tokens in URLs/publication output or use wildcard CORS. Test real browser HTTPS-to-loopback policy; use the existing authenticated host page bridge if blocked, not browser-wide security flags. Embed still chooses only app content, not whether hand modules are built in.
4. Downstream private provider/runtime/target migrations and relocated/different-user/read-only/hardware acceptance remain separate authorized deliveries. This core-only PR certifies fixtures, not a private format or working published hand.

Rollback restores the earlier adapter contract and lifecycle implementation together; preserve already published artifacts and saved presets. Never weaken membership/hash or name gates as a rollback shortcut.

## Risks / Trade-offs

- Full-inventory I/O and antivirus variance -> measure cold/warm phases and choose a finite evidence-backed margin; never trim required runtime files.
- Mapping or reconstruction bugs -> closure-derived coverage, independent readback, adversarial path/hash tests and actual ZIP fixtures.
- Private adapter adoption lag -> explicit versioned migration refusal for Hand packages, no private edits or false success claim.
- Legacy SDK rejects new states -> consumer-only negotiation and old/new host/client matrix; processor capabilities remain unchanged.
- Cancellation/spawn races -> phase/generation fences, cancellable streaming and native owned-tree tests.
- Broader C2 expectations mistaken for this PR -> C2b/C2c are explicit future boundaries; no offline export, neutrality, published transport or hardware acceptance is claimed here.
