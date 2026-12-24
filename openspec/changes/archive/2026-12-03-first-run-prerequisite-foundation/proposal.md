# Proposal

## Why

Some optional plugin features require a file supplied locally by each machine's user rather than redistributed in an application. Packages need a generic, checked contract and the existing prerequisite dialog before a native first-run consumer can safely provide that feature without blocking the application.

## What Changes

- Add an optional version-one user-supplied prerequisite to a version-two mesh package policy, separate from delivery graph node kinds. Define strict declaration, compatibility, validator/converter protocol, typed operands, per-user known-folder identity and finite resource bounds.
- Expose the existing `openMeshSetup` view through panel and host transport adapters. Keep one authored template, all existing classes, icons, CSS, spacing, focus behavior, log/Copy and bottom-right actions; add text hooks and packaged Done-state file-row hiding only.
- Freeze and inventory the declared validator/converter and shared view/resources with the selected CPU closure. Preserve them through configuration and final-artifact reconciliation without reading a provisioned author store.
- Refuse a first-run package when its checked host or target lacks the required capability. Add a tightly scoped, resolver-proven first-party resource policy for existing non-visible UI identifiers, not a plugin scanner waiver.
- Cover this foundation with a neutral fixture, shared-view regressions, negative schema/protocol cases, closure tampering and unsupported-consumer tests. Document the adapter contract and the remaining delivery boundary.

## Capabilities

### New Capabilities

- `packaged-prerequisites`: Strict optional user-supplied prerequisite declarations, portable conversion/check contracts, shared unchanged setup view and capability-gated delivery.

### Modified Capabilities

None. This foundation adds a separately gated optional consumer contract; it does not change author setup, existing graph kinds, CPU policy, ordinary package behavior or native startup yet.

## Impact

Primary surfaces are `packages/control-panel/src/hand-mesh-contract.ts`, `mesh-package-launch.ts`, `hand-mesh-package.ts`, host configuration/staging/artifact contracts, delivery gates, `packages/control-panel/ui/features/hands/hands-mesh-setup.js` and shared UI helpers. Desktop target tests must demonstrate lossless checked resources/configuration. No plugin code is imported to resolve declarations and no new ambient runtime is introduced.

## Delivery series and boundary

This is **part 1 of 3: contract, shared view and checked staging**. It is not a working first-run native host and must not advertise that capability. Actual unsupported hosts remain refused even when fixture targets demonstrate staging.

Part 2 will implement the host-owned native picker/dialog transport, contained validator/converter runner, exact store integrity/publication/recovery, current-user locking and nonblocking launch state machine. Part 3 will complete authenticated owning-page admission for published app content, neutral packaged host resources and Desktop/station target integration with end-to-end fixture acceptance in both Embed modes. Each follow-up requires its own plan and approval; this PR does not modify another repository or certify a station installation.

Final behavior across the series: one optional dialog per unprovisioned launch; compatible per-user stores reused across app identities; Cancel stops owned conversion; X/Escape hide without cancelling and suppress attachment for that launch; next start retries when still unprovisioned. Application input/interaction never waits for setup. No extra licence/notice prompt or user-visible build-tool branding is introduced. Embed continues to choose app content only.
