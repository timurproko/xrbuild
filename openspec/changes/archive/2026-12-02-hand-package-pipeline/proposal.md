# Proposal

## Why

A portable hand app needs its complete skeleton and selected CPU mesh prerequisites, not merely a mesh executable. Existing staging and offline supervision are reusable, but declarations, packageability checks, safety provenance and target preservation do not yet establish a working relocated hand across Desktop, station and Desktop export.

## What Changes

- Supersede PR #107 (`package-mesh-runtime`); recommend maintainer closure after accepting this replacement, without editing/commenting/closing it here. Reuse its verified-closure and narrow name-gate principles. Preserve PR #108's existing missing-payload diagnostic/regression.
- Deliver C1 in this PR: analyze actual app use, resolve declared transitive prerequisites, require a plugin-declared CPU package policy without modifying presets, retain verified provenance through staging, and explain closure decisions and measured sizes.
- The owner's latest decision replaces all earlier execution-mode proposals: packages carry CPU mesh runtime only. A non-CPU mesh preset is unbuildable; there is no settings projection, optional generation packaging, target accelerator probing or execution fallback feature in this change.
- Disable Build with an explanatory tooltip for an unbuildable preset, using the same message as pipeline refusal. Keep the existing Hands preset status pill exactly unchanged. Run and Publish remain unaffected. Only a mesh not set to a declared CPU value is a preset packageability refusal; correction and Embed never disable Build because of mesh. Correction is omitted with an explicit build-report warning through one isolated policy function.
- Permit required runtime operational filenames only with checked prepared-generation provenance and explicit distribution approval; continue rejecting credentials, keys, dot-files, unsafe paths and content leaks.
- Fail before target execution for missing, stale, unverified, unapproved or nonportable prerequisites; never install, download, select another provider or silently omit a selected feature.
- No Hand means no hand closure; mesh None/off means no mesh closure but retains a selected skeleton provider. Ordinary frozen skeleton processing remains supported; portable correction snapshots remain unsupported and correction-enabled packages run without correction, as reported. Embed chooses only local versus published app content: both carry tracker and CPU mesh prerequisites.
- Follow C1 with C2 for target-output reconciliation, neutral native exports and bounded startup verification, then separate private tracker, both CPU mesh runtime and station target deliveries. C1 alone does not claim end-to-end working-hand acceptance.

## Capabilities

### New Capabilities

None; extend existing delivery and hand contracts.

### Modified Capabilities

- `build-pipeline`: selected-use prerequisite graph, receipt-backed runtime provenance, CPU packageability policy and decision/size reporting.
- `hand-postprocessing`: consistent CPU package boundary, unchanged preset status pill, disabled Build with shared CPU refusal, correction omission reporting and Embed-independent hand closure.
- `source-export`: same selected native CPU hand closure, independent of package Embed, with native/source-rebuild requirements distinguished.

## Impact

Core work is centered on control-panel declaration validation, mesh/package/payload resolvers, staging/source call sites, Build-button support metadata, focused tests and owner documentation. C2 separately covers native startup, genuinely neutral artifacts and output reconciliation. No application edits or wire/provider ABI changes are intended.

Private integrations remain in their separate repository and are not changed here. The full roughly 1.2 GB interpreter-based CPU runtime is accepted without trimming, subject to measured delivery sizes. The native licensed-model integration packages its engine only, never models or model-derived data. A later generic first-run user-prerequisite contract reuses validated per-user models, or asks for the user's own originals and converts locally with a packaged native converter; skeleton input continues until provisioned. Model redistribution permission is unnecessary; each machine's user supplies models under their own account. This is P3/follow-on core work, not C1; no machine-only Build label or pill. Applicable notices/authorization and hardware acceptance remain later open items, not blockers to implementing this generic core step. Public artifacts use roles only; the private task handoff names the concrete ordered plugin work.
