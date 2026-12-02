# Tasks

These four groups match this PR's Implementation outcomes in order and cover C1 only. C2, P0–P4 and A1 are separate deliverables described in design.md, not completed by ticking this change. C1 implementation is approved; completion is recorded per task below. The latest owner decision is CPU as authored, GPU as authored with verified GPU plus CPU base; no build-time GPU-to-CPU projection.

## 1. Build resolves only the prerequisites selected by the app and delivery context

- [x] 1.1 Add bounded versioned delivery declaration parsing and v2 payload adapters with owner-qualified dependency/notice/external requirement references; add neutral fixtures covering invalid versions, cycles, bounds, collisions and unknown owners, and document the declaration in the plugin contract.
- [x] 1.2 Freeze input methods, effective provider, resolved preset/profile, mesh/correction settings, Embed and target capabilities once; add resolver tests for no Hand, None/off, concrete provider prerequisites, selected profile models/portable rig calibration and source-change rejection without preset mutation.
- [x] 1.3 Add dependency-ordered prerequisite checks for present/prepared/verified/explicitly redistributable/portable and required notices, with named recovery errors before target entry; fixtures must independently remove a provider model, config, library, notice and prepared generation and preserve previous output.
- [x] 1.4 Enforce Embed-off enabled-mesh and portable enabled-correction preflight refusal, leave web exclusions unchanged, and treat Desktop-native export as an embedded context; add focused call-site tests and document explicit Embed/None/Off recovery in Hands and export docs.

## 2. Package policies freeze authored CPU or GPU generations and portable capability metadata

- [ ] 2.1 Add generic schema-validated mode selection, generation dependencies, contained package launch descriptors and requested settings preservation; fixtures must show CPU excludes an installed or absent GPU overlay and GPU includes both matching generations without hard-coded plugin names.
- [ ] 2.2 Verify each selected CPU/GPU generation's receipt and exact membership/pins, bind GPU compatibility to the CPU base and propagate checked identities through the resolved closure; fixtures must refuse missing/stale/foreign/unapproved GPU or base and changed files instead of silently delivering CPU.
- [ ] 2.3 Freeze bounded target capability checks and ordered packaged CPU fallback descriptors with validated settings and no ambient executables, setup compilers or unbounded retry; reject unavailable/unsafe launch paths and add serialization/capability-negotiation tests, including refusal by pre-C2 consumers.
- [ ] 2.4 Preserve the saved preset and authored requested mode byte-for-byte; add regression tests for schema mismatch, unchanged preset revision and no CPU-projection log, and document the CPU-only versus GPU-plus-base contract and separately deferred target fallback execution.

## 3. Receipt-backed runtime provenance admits operational files without weakening safety

- [ ] 3.1 Split operational filename restrictions from non-negotiable safety/secret/path checks and mint internal per-file verified-generation provenance; tests must accept required runtime headers/libraries/config/test folders but deny source-root runtime strings, forged proofs and plugin/dependency proof laundering.
- [ ] 3.2 Require explicit redistribution approval and notice coverage for privileged runtime files, exclude author receipts and retain full rules for plugin-supplied portable boots; add missing-approval/notice and receipt-exclusion tests and document consistency versus legal approval.
- [ ] 3.3 Carry proof only for exact verified bytes and destination mappings through copying and native source staging; add source/destination traversal, hardlink/symlink/junction/reparse, reserved name, case collision and changed-byte negative tests, preserving ordinary hidden app-source support.
- [ ] 3.4 Retain dot-file, credential, key/certificate/keystore, author-path and build-tool-marker refusals; add adversarial tests and retain the existing missing-mesh-payload regression from PR #108 without reimplementing its diagnostic or adding a blanket leak waiver.

## 4. Build decisions and measured sizes accompany the shared immutable staged closure

- [ ] 4.1 Integrate graph results with the existing resolve-stage-verify path used by hosted packaging and native source delivery, without target-specific dependency scans; fixtures must compare provider/profile/runtime/config inventories for Desktop, a station-style target and Desktop export and refuse changed inputs.
- [ ] 4.2 Add included/excluded/blocked/external prerequisite summaries with reason chains, generation/digest, counts and measured bytes plus deduplicated totals; snapshot tests must distinguish unknown excluded inventory size, zero shipped bytes, CPU-only versus GPU-plus-base costs and external destination requirements.
- [ ] 4.3 Emit a neutral portable closure summary without author paths, live secrets or receipts and record measured stage/target phase values honestly; fixtures must check redaction, no fabricated archive/installed/peak measurements and bounded cancellation on a large synthetic inventory.
- [ ] 4.4 Update owner docs for graph/policy migration, safe runtime-name exceptions, Embed/correction boundaries, measurements and C1 limitations; run affected packaged-postprocessing, payload/staging and native source resolver tests only, and state that real runtime/neutral-export/startup/Station acceptance awaits C2 and private companion deliveries.

## Workflow follow-up

- C2 delivers consumer/output reconciliation, genuinely neutral native Desktop export with included offline built-app launch, GPU destination checks/CPU fallback and bounded verification/preparation; plan its linked spec deltas separately.
- P0–P4 deliver the ordered private rights/notices, tracker, interpreter-based mesh, native mesh and station migration work. Do not edit the private repository as part of this task or mark its delivery complete here.
- A1 records real CPU-only/GPU measured sizes and relocated offline/read-only/different-user acceptance across all three outputs, with compatible-GPU execution and unsupported-GPU fallback, both hands and owner rig/station sign-off. Fixture results are not hardware acceptance.
