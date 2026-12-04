# Proposal

## Why

A real selected-provider closure is blocked by absolute build-machine paths in the core-built host, including linked browser-wrapper assertion strings. Existing path-map flags and cache freshness do not establish that the actual shipped bytes are portable; fix this producer boundary first without weakening the gate.

## What Changes

- Deliver **C2b.1**, the priority path-free native build and cache portion of C2b. Split end-user neutrality and offline Desktop export into a second, separately approved PR rather than delaying the last path blocker behind that larger migration.
- Build the host, packaged mesh supervisor and any other core-authored executable/library actually admitted to the package closure with a checked portable compiler/linker policy covering linked static objects, generated source, assertions, debug-directory/PDB references, resources and manifests.
- Reject author/cache/source/build-root leakage before a new managed runtime becomes active; retain the ordinary delivery content gate unchanged as the independent final check. No authored-binary exception, supplier review, byte patching or filename-only sanitization.
- Version and fingerprint the portable recipe and all its CMake inputs. Reject old/missing-policy managed receipts and stale source/dependency output with actionable Rebuild guidance; do not silently reuse the cached path-bearing host or fall back from an invalid managed cache to source-local binaries.
- Preserve the developer host's existing names, UI, logs, plugin ABI and launch behavior. Keep symbol files outside package payloads and keep explicit source-local development builds available.
- Add real Windows build/gate and relocated Desktop smoke coverage, including binary scans of every native package member for actual author roots and negative stale/tamper cases. Fixtures alone cannot certify this outcome.
- **Not delivered here:** neutral product identity/ABI/config names, built-app offline source export, published-content mesh, first-run prerequisites, target-machine path settings, private provider changes or hardware acceptance. These remain explicit work, not claimed complete by a path-clean host.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: path-free core-native producers, portable-recipe-aware cached runtime admission and rejection of path-bearing output before runtime activation.

## Impact

Primary areas are `native/host/CMakeLists.txt`, `native/mesh-supervisor/CMakeLists.txt`, a shared native CMake policy, `packages/control-panel/src/{host-build,host-artifacts}.ts` and focused native/cache/package tests. Audit provider-session linked objects and any shipped core helpers rather than assuming every host build output ships. Owner documentation describes the new recipe, cache migration, evidence and C2b split.

Avoid the first-run-prerequisite PR's staging/gate/config/dialog/workflow files and the parallel target-machine path-setting work. Reuse existing CI workflows, with explicit native workflow dispatch on the implementation head where automatic draft checks omit native builds. No private source, paths or review inventories enter public artifacts. No source-export spec or launcher behavior changes in this PR.
