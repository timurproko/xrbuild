# Design

## Context

Baseline is main `8417dc6`. See proposal.md for motivation and the archived `2026-12-02-hand-package-pipeline` and `2026-12-03-hand-package-host` designs for C1/C2 boundaries.

Observed, not yet reproduced by a fresh native build in this planning phase:

- The host CMake already adds deterministic/path-map options to `xrb-host` and `libcef_dll_wrapper`, and a basename-only PDB reference to the host. Evidence nevertheless contains absolute browser-wrapper source paths in a real cached host. Do not assume adding another flag fixes it: inspect effective compile/link commands, path-map precedence, canonical path spellings and cached wrapper objects.
- `mesh-supervisor` is a separately compiled portable variant with `MESH_PORTABLE`; `xrb-mesh-supervisor` is the authoring helper. The package resolver selects the former. Keep their runtime behavior distinct.
- Provider-session builds several helpers and a static common library. `hostContent` currently selects an explicit host/browser allowlist; mesh staging adds its supervisor separately. Audit actual selected native membership, not every file in a Release directory.
- `host-artifacts.ts` binds a version-1 receipt to core/source, source fingerprint and whole-runtime output fingerprint. The source fingerprint enumerates specific source roots/files; a new shared CMake policy must be added explicitly. Receipt reading verifies bytes but does not itself compare current source fingerprint. Host freshness and consumer admission must agree about obsolete portable builds.
- `host-build.ts` publishes a fresh immutable `r-*` copy after CMake success and input/output consistency checks. It does not certify the copied native bytes path-free before writing a complete receipt.
- Source export currently maps filenames to neutral names but still refuses branded bytes; default source launch still needs JavaScript build tools. Neither behavior is fixed by path mapping.

## Goals / Non-Goals

**Goals:** eliminate the measured authored-host path blocker at build time; cover every selected core-native artifact and linked object; make stale cache reuse fail closed; preserve existing native consumers; obtain real built-byte and relocated-launch results before claiming implementation acceptance.

**Non-goals:** changing the development host's identity or ABI, claiming all packaged branding removed, changing source-export launch semantics, published HTTPS mesh admission, first-run dialogs/provisioning, destination calibration/path settings, supplier-byte sanitization, private source changes or hardware certification.

## Decisions

### 1. Central portable policy, applied before relevant compilation

Add `native/cmake/PortableArtifacts.cmake` as the single compiler/linker policy. Managed builds explicitly enable a portable-path option; explicit source-local development builds keep their default configuration and names. Apply the policy to the host, actual packaged supervisor and every selected core-native target, including linked static targets and the browser wrapper before their objects are compiled. Keep authoring-only helper semantics unchanged; scan any such helper if future closure rules select it.

Normalize actual source, dependency, generated-source and build roots, accounting for Windows separators, drive case and canonical resolved paths. Use toolchain-supported prefix mapping with deterministic compilation, explicitly inspecting emitted commands and whether repeated path-map arguments replace one another. Prefer one reviewed complete mapping set with specific nested roots taking precedence. Relative replacement roots are role-based (`runtime-src`, `runtime-deps`, `runtime-build`), never a user identity or repository location.

Use basename-only linker PDB references for each shipped PE and preserve separate symbols/maps for debugging without copying them into packages. Check `__FILE__`, assert strings, debug-directory records, generated/embedded manifests, resources and static-library contributions. Do not disable assertions merely to remove paths, redefine `__FILE__` by unsafe source substitution, strip required legal text, rename contaminated binaries, or patch built bytes. Unsupported compiler mapping must fail actionably rather than silently produce a supposedly portable artifact.

Alternative rejected: scan-only suppression, authored-binary supplier reviews, hard-coded author paths or a build in an accidentally short checkout. These mask the producer defect or fail at the next machine.

### 2. Portable recipe is part of managed cache identity

Extend the existing host receipt and fingerprint with a versioned portable-build policy identity. Include the shared policy file and every newly included CMake input; continue binding native dependency pins and source/output identities. An old complete receipt is not evidence that the portable recipe ran. Source timestamp comparisons alone are insufficient.

Managed host admission and freshness must recognize old/missing policy as Rebuild-required, including packaging consumers. Invalid managed state never falls back to source-local output. Do not remove old immutable runtime folders, packages, user settings or another builder's lock. Rebuild uses the current lock/owned-process transaction, a fresh policy-specific build tree when needed to prevent reuse of old wrapper objects, and a new runtime generation. Read-only discovery creates nothing and starts no build.

Keep explicit source-local development available. Its binaries remain subject to the existing package gate if supplied explicitly; this change adds no permission to package a path-bearing development build. Test the ordinary packaging selection route against an old cached receipt, not only the receipt parser in isolation.

Alternative rejected: relying on the CMake file's timestamp or bumping a receipt number while reusing unrebuilt static objects. Both can preserve the actual offending host.

### 3. Check actual bytes before cache activation and again at delivery

Before a complete managed receipt is published, enumerate selected core-native outputs and run the existing author-path/protected-root scanning primitives against the real output bytes, with actual core/workspace/dependency/build roots. Report member and finding, keep output unchanged and leave the generation inactive on failure/cancellation. Hash/check the exact immutable generation selected for activation so copying cannot substitute different bytes after the scan.

Reuse scanning semantics through a focused native-build verifier rather than editing the parallel first-run task's `delivery-gates.ts` or introducing a second allowlist. Core-built host and supervisor get no path exception. Pinned upstream browser binaries retain their existing exact compatibility policy; scan every native package artifact for the actual author's roots independently of supplier exceptions. The normal resolve-stage-verify gate and final artifact reconciliation remain independent barriers and are not bypassed by a portable receipt.

Build tests deliberately introduce a contaminated successful output and require no complete/active receipt. Ordinary gate tests use the freshly built host and supervisor, not inert PE fixtures, with no exception context for those authored binaries.

### 4. Bounded validation, unchanged authoring behavior

After approval, rebuild the real host, linked browser wrapper and supervisor from a clean portable-policy build tree. Record toolchain/version, inputs, artifact hashes and the exact native membership. Scan all package-native files in ASCII/UTF-8, UTF-16LE and normalized separator/case forms for actual author/source/build/cache roots; inspect PE debug records and resources/manifests too. Retain counts, hashes and diagnostics outside source. A skipped real-native lane is missing evidence, not pass.

Run targeted cache, host-build, delivery-content and Desktop-package regressions locally, plus the real rebuilt native host tests and packaged-supervisor lifecycle checks. In accordance with the shared delivery workflow and the brief's final Rules, do not run the full local control-panel/desktop suites; use existing CI for integration coverage, explicitly dispatching its existing native workflow on the exact implementation branch/head because draft automatic checks omit native. Record pending/failing current-head state without waiting for CI before handoff. This explicitly supersedes the earlier full-local-suite sentence in the brief, not its native acceptance requirement.

Make a real Desktop ZIP containing a simple built app and actual host/runtime, extract it to a different directory with spaces/non-ASCII, make install content read-only, remove ambient build tools from its environment and launch with author locations unavailable. Observe rendered startup, normal exit and no descendants after cleanup; compare installed hashes before/after. Exercise packaged mesh supervisor containment with controlled fixtures without claiming real tracker acquisition. Use real optional runtimes only when separately supplied and approved; otherwise disclose that limit. Stop every test-owned app/server before reporting.

No `.github/workflows/ci.yml` edits are planned: the first-run PR owns overlapping workflow work. An explicit existing native dispatch supplies exact-head coverage; if a reusable test entrypoint is needed, add it in this task's own test files and document the invocation without modifying another task's files.

## C2b split and remaining exact naming plan

This PR is **C2b.1 only**. All current end-user/development names stay as they are here. The following **C2b.2 proposal**, not implementation in this change, retains the rest of the task:

| Packaged role | Proposed neutral name | Planned configuration owner |
| --- | --- | --- |
| Host | `app-host.exe` | Dedicated portable CMake target/output identity and shared package/source mapping |
| Mesh helper | `mesh-supervisor.exe` | Existing separately compiled `MESH_PORTABLE` target, with full string/resource audit |
| Provider library | `app_<provider>.dll` | Provider-owned portable build using a generic neutral SDK ABI variant; no renamed branded exports |
| Provider runtime inventory | `runtime-manifest.json` | Shared generated package/source metadata mapping |
| Host configuration | `config.json` | Compiled portable host default plus checked package/source mapping |
| Window/version/log identity | app title, otherwise `Application` | Compiled portable identity header/resource template and app-scoped state/log defaults |

C2b.2 must compile genuinely neutral bytes, including ABI exports/imports, literal build-tool strings, internal resource identity and error/log messages; developer targets keep existing branding. Proposed shared identity configuration is `native/cmake/PortableIdentity.cmake` with a generated header/resource template, not scattered filename rewrites. Audit all generated native filenames and replace every remaining branded manifest/config reference. Concrete provider implementations remain owned by their repositories and need their own compatible builds.

C2b.2 also includes the frozen built app and native runtime in Desktop source export, with a default root `start.cmd` taking the offline built-app path and a separately named explicit source-development launcher retaining pinned Node/pnpm install/build. Include a native launcher if command-shell dispatch alone cannot supply the required contained/default launch. Editable source rebuild stays in a writable copy; browser-only source behavior and the shell launcher retain their documented separate semantics. Update source-export specs then, not by implying this PR already changes them.

C2c remains separately authenticated published-content mesh. First-run prerequisites and destination-path settings stay with their parallel tasks. No follow-up PR is opened or implemented until separately approved.

## Migration Plan

1. Land C2b.1 after approved implementation, real native checks and exact-head CI submission. Old managed host receipts become Rebuild-required; preserve their folders and already published packages.
2. Provide downstream owners a newly built path-free host/runtime and exact hashes for ordinary closure verification. A fresh real private package run is downstream acceptance, not a result inferred from public fixtures.
3. Plan/approve C2b.2 with neutral identity/ABI/native-export spec deltas and compatibility matrix. Keep branding/offline-export requirements explicitly outstanding until it lands.
4. Roll back producer/cache-policy changes together if necessary; never mark an old path-bearing cache portable or weaken a gate to recover output.

## Risks / Trade-offs

- Prefix-map semantics or stale static objects retain paths -> inspect real emitted commands, clean policy-specific compilation and scan real final PEs.
- Debugger source lookup changes -> keep symbols/maps outside payloads and document relative source mapping without embedding author locations.
- Cache migration strands a usable development runtime -> actionable explicit Rebuild, retained old generations, no hidden deletion or source-local fallback from invalid managed state.
- Path-free output mistaken for complete neutrality -> name the remaining branded bytes and C2b.2/offline-export boundary in every handoff.
- Overlap with parallel work -> confine implementation to native build/cache/verifier/test files; do not edit shared staging/gate/config/dialog/workflow files owned by the first-run task or target-path settings.
- Relocated fixture launch mistaken for hardware acceptance -> report real app startup/supervisor containment separately from destination driver/device/tracking acceptance.
