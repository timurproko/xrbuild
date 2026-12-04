# Proposal

## Why

The shared dialog and native prerequisite runtime are on main, but production packages and native source exports still refuse the declaration. Complete the checked delivery path so a packaged app can provision optional local data once per runtime user, reuse it across apps and remain usable with skeleton input throughout setup.

## What Changes

- Preserve the approved shared dialog exactly: no style, spacing, typography, layout or template redesign. Retain the already-landed packaged no-Cancel policy, disabled stationary Install and whole-file-row hiding on Done; keep panel Cancel unchanged.
- Change native packaged dismissal ownership: corner X, Escape, native window close and app quit cancel and drain owned conversion safely, fence attachment and leave the journal/store recoverable. This deliberately replaces the earlier hide-and-continue native policy, without changing the renderer's hide notification into a panel Cancel action.
- Enroll reviewed production host artifacts and the Desktop target through exact provenance and final-artifact readback. Support the same built-tree prerequisite contract for station-style targets that preserve and reconcile every local tool/resource/configuration member. Unreviewed hosts and unsupported targets continue to refuse clearly.
- Keep the entire hand/prerequisite module local in both Embed modes. Consume separately owned published-page mesh admission only after it lands on main; do not duplicate or weaken that admission.
- Admit Desktop-native source export only with complete destination-bound resource, tool, configuration and launcher provenance plus extracted-ZIP reconciliation. Keep ordinary branding, path, credential, integrity and distribution gates blocking.
- Exercise a neutral plugin through real built/extracted packages and native exports: nonblocking first start, actual picking/install/acknowledged activation, silent restart/cross-app reuse, close/quit recovery, tamper repair, injected help opening and picker defaults/filter. Enroll the matrix in head-bound CI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-prerequisites`: packaged close cancellation, audited production host/target enrollment and actual built-package acceptance while preserving the approved single view and nonblocking lifecycle.
- `source-export`: destination-bound native prerequisite provenance and extracted-artifact reconciliation before source ZIP publication.

## Impact

Primary surfaces are prerequisite lifecycle/dialog modules and native fixtures; control-panel prerequisite support/resources, mesh package resolution, staging/artifact/gate contracts; Desktop packaging; native source staging/export; public prerequisite/export/target documentation and focused CI enrollment. Native build provenance may require narrow changes to the existing host producer, not a second build recipe.

No private plugin/source/data changes or new ambient toolchain are included. A separate plugin adapter must implement the already-landed capability/broker protocol; an existing pathname CLI is not implicitly compatible. Actual private installer/device and different-account acceptance remain separate measurements, not claims made by a neutral station-contract fixture.

## Dependency and compatibility boundary

The base is main at `a8ea126`. PR 122 owns published-page host admission and its native host files; this change avoids those files and consumes its result from main. If that path is still unsupported, online execution remains explicitly blocked rather than claimed as delivered; completing both-mode acceptance depends on that upstream work. Packages without a declaration, author setup, CPU-only policy and current provider behavior remain unchanged.
