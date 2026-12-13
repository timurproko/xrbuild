# Proposal

## Why

The owner observed 114 GB in four development-sandbox folders from two already-removed worktrees on 2026-12-13, plus one day's unmanaged short-path build/test roots: 22 GB and 160000 files in one root, 3 GB in another, and hundreds of fixture workspaces. Sandbox recovery and test scratch currently have no unified bounded cleanup path.

## What Changes

- Deliver one bounded, safe development-sandbox lifecycle: record the owning checkout, collect recorded-owner orphans after startup, bound refresh backups, and add `pnpm panel:dev:clean` with size listings and lock-aware refusal/skip behavior.
- Keep unowned legacy snapshots without inferring ownership from hashes or source paths. Adopt ownership only when that snapshot is actually launched and validated by its checkout.
- Propose a narrow backup exception: retain a backup containing development signing material until explicit cleanup; block another refresh rather than replace that sole recovery copy. Other backups expire after the next distinct successful launch.
- Require canonical containment, no traversal through links/junctions, extended-length Windows deletion and nonfatal background cleanup errors.
- Add a separate second outcome: xrbuild consumes the workflow-owned per-task `DELIVERY_SCRATCH` contract for test/native-check output, with one documented repository fallback and per-run final cleanup/keep-for-debugging; do not build a competing task/root manager here.
- Document the lifecycle and commands in `docs/development.md`; extend the same wipe command to eligible xrbuild-owned scratch runs without touching workflow-owned task state or arbitrary legacy roots.
- Include a separate small implementation commit replacing personal scratch-path examples in `openspec/changes/archive/2026-12-12-run-parameter-declaration/design.md` with managed-runner commands, and correct the other two named archived designs' ad-hoc drive-root instructions. The shared AGENTS one-line rule must originate in the workflow template, not a local repository edit.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: add managed development-sandbox collection and explicit cleanup, bounded backup retention, and workflow-scratch consumption for repository test/native validation commands without weakening production workspace/runtime ownership.

## Impact

Sandbox lifecycle modules/CLI plus new lightweight test/native-check runner adapters, affected root/package/CI command entry points, embedded test-environment forwarding and compact fixture-path settings; shared storage utility/public declarations as needed; docs and three archived examples. Workspace package links/lock may change, no new registry dependency. Production host cache/publication semantics remain unchanged. The workflow owns task scratch allocation, markers, crash aging and finish/cleanup; this plan only consumes that contract. Approval is required before implementation, especially for signing retention and the measured scratch prefix budget.
