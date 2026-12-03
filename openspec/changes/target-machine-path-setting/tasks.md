# Tasks

## 1. Plugins declare target-machine text settings through existing Settings metadata

- [x] 1.1 Add and validate optional boolean `targetMachinePath` on text runtime settings only; declaration tests cover true, false, omission, invalid types and forbidden panel/service/non-text uses.
- [x] 1.2 Preserve the annotation in checked metadata and existing generic Settings without UI or preset edits; metadata/default/settings regressions demonstrate unchanged existing values and renderer contracts.
- [x] 1.3 Document the generic declaration and its Settings-only ownership in public plugin documentation, including the neutral calibrationPath example and no automatic target-file provisioning.

## 2. Packages preserve only declared target paths with author-root protection and explicit build reporting

- [x] 2.1 Derive an immutable exact-location/value policy from selected provider owners and checked metadata before portable configuration admission; integration tests reject missing, wrong-owner, unselected, forged and changed declarations.
- [x] 2.2 Collect actual workspace/repository/profile/source/preparation/stage/work/output roots and apply existing normalized and byte-backstop checks before admitting target values; real staging tests reject each protected root and traversal/encoding/separator variants.
- [x] 2.3 Carry the policy through real staging into a root/inventory/hash-bound config gate context; tests accept only the declared scalar and reject identical values in undeclared fields, another plugin, nested objects, arrays, other config locations and other files.
- [x] 2.4 Preserve strict checks when the shared native-source bridge remaps the admitted configuration; focused source/config regressions demonstrate fresh context binding and no privilege on other export files.
- [x] 2.5 Report carried absolute target settings with provider, setting and exact value in the build job log while portable summaries omit the absolute value; staging assertions show no target-file reads, copies or implicit verification.
- [x] 2.6 Preserve exact values in frozen and Desktop-installed config for both Embed modes, with empty/relative behavior unchanged; package regressions retain branding, credentials, integrity, reconciliation and existing output protections.
- [x] 2.7 Document admission, protected roots, external-target responsibilities and reporting in delivery documentation; run focused affected tests and strict type/name checks, with commands and results recorded.
- [ ] 2.8 Publish the implementation head and dispatch existing CI on that branch so full control-panel and desktop-package suites execute without making the PR ready; record the exact head and dispatch/run evidence without waiting for completion.
