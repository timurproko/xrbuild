# Proposal

## Why

The owner observed 114 GB in four development-sandbox folders from two already-removed worktrees on 2026-12-13. Each sandbox was 20–35 GB and refresh retained another complete snapshot indefinitely; neither orphan collection nor an explicit whole-root cleanup command exists.

## What Changes

- Deliver one bounded, safe development-sandbox lifecycle: record the owning checkout, collect recorded-owner orphans after startup, bound refresh backups, and add `pnpm panel:dev:clean` with size listings and lock-aware refusal/skip behavior.
- Keep unowned legacy snapshots without inferring ownership from hashes or source paths. Adopt ownership only when that snapshot is actually launched and validated by its checkout.
- Propose a narrow backup exception: retain a backup containing development signing material until explicit cleanup; block another refresh rather than replace that sole recovery copy. Other backups expire after the next distinct successful launch.
- Require canonical containment, no traversal through links/junctions, extended-length Windows deletion and nonfatal background cleanup errors.
- Document the lifecycle and explicit destructive command in `docs/development.md`.
- Include a separate small implementation commit replacing personal scratch-path examples in `openspec/changes/archive/2026-12-12-run-parameter-declaration/design.md` with `C:/xrb/rpd`; this plan does not edit that archive yet.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: add managed development-sandbox collection and explicit cleanup, and specify bounded backup retention without weakening freshness, isolation or exclusive launch leases.

## Impact

`packages/control-panel/src/dev-workspace.ts`, proposed cleanup/lease modules and targeted tests; `tools/dev-panel/dev-panel.mjs`, its declaration, new cleanup entry; root script; public dev export; developer docs; one archived design example. No new dependencies, native changes, private workspace access, devices, port changes or full local test run. Approval is required before implementation, especially for the signing-recovery retention exception.
