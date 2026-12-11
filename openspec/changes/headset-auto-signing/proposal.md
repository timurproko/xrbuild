# Proposal

## Why

A new headset app cannot build until the person manually creates a keystore and secret file, even after installing all packaging tools. The owner approved automatic local identity creation, while requiring existing and partial identities to remain protected against replacement.

## What Changes

- A first explicit Build creates a per-app local signing identity only when the identity directory is wholly absent, then continues without a provisioning prompt or manual files.
- Read-only Setup status treats that safe, absent state as buildable once tools are ready, explains automatic creation, and later shows the created identity's location. Existing invalid or partial identities still block before staging.
- Creation is exclusive, atomic, cancellable and user-private; both generation and subsequent signing keep passwords off command lines, logs, artifacts and snapshots.
- Development snapshot copying excludes signing storage without reading its contents; package/source leak fixtures guard both permanent and temporary signing material.
- Documentation replaces the manual-provisioning-only rule, explains backup and local-development scope, and retains existing identity compatibility.
- Import-existing UI is a separate follow-up; this change continues to accept an already complete, explicitly provisioned identity without modifying it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: automatic local headset identity lifecycle, non-destructive prerequisite checks, private credential transport and signing-storage exclusion from delivery and development snapshots.

## Impact

- Based on PR #186's preflight implementation, merged into this task branch from `origin/fix/headset-signing-preflight` at `51f4620a2ec2c3dea78f7dd869d9ae0a1e24e90b`; PR #186 was still open when inspected. The draft targets the repository default branch `main` and depends on #186 landing first.
- Headset packager signing, ownership and mobile-build modules; generic packager pre-build lifecycle and panel admission; development workspace snapshot copying; focused signing, pipeline, source-export and public leak fixtures.
- No automatic tool downloads, device launch, store/release signing, import form, project identity change or new runtime dependency is planned.
- Product decisions and recommended answers are in `design.md`; implementation remains pending plan review under the task's final handoff rule.
