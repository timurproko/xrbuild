# Proposal

## Why

The merged prerequisite foundation checks declarations, resources and delivery contracts but has no native consumer. Packaged applications need a contained local installer and recoverable per-user store without ever delaying application or skeleton input startup.

## What Changes

- Implement the version-one native check/install/cancel transport for fixed inventoried plugin tools, with actual Windows process containment, handle-scoped capabilities, finite memory/disk/time/output limits and owned process-tree cleanup.
- Resolve the runtime user's LocalAppData child store, check exact immutable inventory plus plugin domain/schema evidence, serialize compatible apps, and publish validated generations with automatic crash recovery outside the exact store root.
- Host the existing shared Install prerequisites dialog in a dedicated trusted local browser, with native local picking filtered by declared types and defaulting to Downloads or Documents, the current theme/fonts, normalized progress/errors and Done hiding the file row. Preserve all existing markup, styles and authoring behavior; introduce no second dialog, legal message or visible build-tool name.
- Integrate an optional nonblocking startup lifecycle: valid stores are reused silently across compatible apps, unsuccessful checks offer at most one dialog per launch, Cancel stops owned work, and X/Escape hide without cancelling while suppressing mesh attachment for that launch. Unprovisioned future launches ask again.
- Add a neutral native fixture and real process/filesystem/browser regressions for missing, valid, invalid, incompatible, cancelled, closed, interrupted, tampered, reused and concurrently provisioned stores. Keep unsupported artifact/target refusal and document the part-three integration boundary.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-prerequisites`: native enforcement of the existing local operation and shared view contracts, exact shared-store publication/recovery, cross-app synchronization and asynchronous optional-feature lifecycle.

## Impact

Primary implementation surfaces are new prerequisite runner/store/dialog/lifecycle modules under `native/host/src/`, narrow hooks in `main.cpp`, `packaged_mesh.{h,cpp}` and the CEF renderer/client, new CEF-free native fixture tests, and `docs/user-prerequisites.md`. Native tools must adopt the published capability/handle protocol separately; standalone legacy CLI operations are not assumed compatible.

Unavoidable shared-file edits are additive native source/test/link entries in `native/host/CMakeLists.txt`, coordinated with PR 118; no portable build/cache recipe, `host-build.ts`, `host-artifacts.ts` or package-config admission changes are planned. PR 117's plugin settings admission stays untouched. A focused CI entry for the new native harness may be added to the existing native lane; existing explicit CI dispatch supplies full Node and host integration coverage.

This is part 2, not release-wide target acceptance. Part 3 retains authenticated published-page admission, production artifact enrollment and Desktop/station target integration and installation acceptance. The native dialog implementation is common, not target-specific; Embed continues to choose app content only. Complete neutral packaged native identity remains a separate artifact dependency, never a scanner waiver or a claim that the currently branded development host is redistributable.
