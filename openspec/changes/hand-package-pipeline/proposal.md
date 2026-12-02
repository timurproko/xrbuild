# Proposal

## Why

A portable hand app needs its complete skeleton and selected mesh prerequisites, not merely a mesh executable. Existing staging and offline supervision are reusable, but declarations, package-only execution policy, safety provenance and target preservation do not yet establish a working relocated hand across Desktop, station and Desktop export.

## What Changes

- Supersede the plan in PR #107 (`package-mesh-runtime`); recommend that the maintainer close it as superseded after accepting this replacement. Do not modify that PR. Reuse its verified-closure approach and narrow name-gate principle, not its CPU-only distribution or incomplete integration assumptions.
- Build from current main, including PR #108's existing missing-mesh-payload diagnostic and regression; preserve rather than reimplement them.
- Deliver the first of two core steps in this PR: analyze actual app use, resolve declared transitive prerequisites for the authored execution mode without editing presets, retain verified provenance through staging, and explain closure decisions and measured sizes.
- Require generic plugin-declared mode/dependency policy. CPU presets carry the CPU generation only; GPU presets carry the verified GPU generation plus its CPU base and run GPU as authored. Declare target GPU/driver checks and an explicit CPU-base fallback with a clear runtime log line, then skeleton-only fallback if CPU cannot run.
- Permit required runtime operational filenames only with checked prepared-generation provenance and explicit redistribution approval; continue rejecting credentials, keys, dot-files, unsafe paths and content leaks.
- Fail before target execution for missing, stale, unverified, unapproved or nonportable prerequisites; never install, download, select another provider or silently omit a selected feature.
- Make boundaries explicit: no Hand means no hand closure; mesh None/off means no mesh closure but retains a selected skeleton provider. Embedded hosted output supports frozen declared mesh closure; Embed off with an enabled mesh and portable builds with enabled correction are refused with recovery guidance.
- Follow with the second core step for target-output reconciliation, genuinely neutral native exports and bounded startup verification, then separate private tracker, both mesh runtime and station target deliveries. The full feature is not accepted until all steps pass relocated offline acceptance; this first PR alone does not claim that result.

## Capabilities

### New Capabilities

None; extend the existing delivery and hand contracts.

### Modified Capabilities

- `build-pipeline`: selected-use prerequisite graph, checked runtime provenance, package execution policy, exclusions and decision/size reporting.
- `hand-postprocessing`: remove contradictory package exclusions, define unsupported correction and online mesh boundaries without changing live mesh processing.
- `source-export`: use the same selected native hand closure and distinguish a source rebuild from offline native execution.

## Impact

Core work is centered on control-panel plugin/mesh declaration validation, `hand-mesh-package.ts`, `plugin-payload.ts`, `package-content.ts`, `package-staging.ts`, delivery/source resolver call sites, focused tests and owner documentation. The following core step also touches native packaged-mesh startup, portable host/provider artifacts and target/output verification. No application edits or wire/provider ABI changes are intended.

Concrete integrations remain in their separate private repository and are not changed here. The owner has authorized both mesh families, including licensed model redistribution and the full roughly 1.2 GB interpreter-based CPU runtime without trimming; the latest decision requires GPU runtimes too when the preset requests GPU, superseding the original CPU-only instruction. Exact model/reference and GPU-runtime redistribution wording, transitive notices, measured CPU-only versus GPU sizes and hardware acceptance remain explicit deliverables, not inferred from a manifest flag. Public artifacts use roles only; the private task handoff contains the concrete ordered plugin work and wording for confirmation.
