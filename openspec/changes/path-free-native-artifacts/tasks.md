# Tasks

These three groups match the draft PR's Implementation outcomes in order. This change is C2b.1 only; C2b.2's neutral identity and offline source export are not tracked as implemented here.

## 1. Core-native package artifacts are compiled without absolute build-machine paths

- [x] 1.1 Add the shared portable CMake policy and explicit managed-build option; inspect actual compile commands and rebuild the browser wrapper, host and packaged supervisor in a clean policy-specific tree, demonstrating relative assertion/source strings and basename-only PE PDB references without changing development target identity or disabling assertions.
- [x] 1.2 Apply the same policy to every selected core-native target and linked static/generated object, auditing the actual package membership against the host allowlist and mesh resolver; add focused configuration tests for nested dependency/build roots, separator/case forms and unsupported mapping tools, with no exception or binary patch.
- [x] 1.3 Add an opt-in real-built-host/supervisor content-gate regression using their actual emitted bytes and no authored-binary exception context; scan every native package artifact for actual author/source/build/cache roots, inspect resources/manifests/debug records, and retain exact artifact hashes/results outside the checkout.
- [x] 1.4 Document the portable build option, affected targets, relative symbol-source lookup and the remaining branding/export boundaries in a dedicated owner document; run rebuilt native host tests and focused supervisor containment tests, reporting skips/failures honestly and retaining development launch/provider compatibility assertions.

## 2. Managed host caches reject obsolete portable recipes and stale native output

- [x] 2.1 Version the portable recipe in host receipt creation/admission and include the shared policy plus all relevant CMake/source/dependency inputs in freshness; cache tests reject old complete receipts, missing policy, changed included policy files and changed pins even when executable timestamps appear current.
- [x] 2.2 Route an obsolete managed cache through explicit Rebuild guidance and a fresh policy-specific build without deleting earlier runtime generations or falling back to source-local output; exercise ordinary packaging selection, read-only discovery, successful migration, cancellation, failed rebuild and concurrent lock refusal with focused host-cache/build tests.
- [x] 2.3 Preserve output-integrity checks and explicit development builds; tests reject replaced runtime members and incomplete receipts while preserving previous packages and author settings, and document the one-time rebuild/recovery behavior alongside the cache changes.

## 3. Managed runtime publication rejects path-bearing output before activation

- [x] 3.1 Add a focused pre-publication native-output verifier reusing existing path/protected-root scan semantics, with no delivery-gate edits or new allowlist; successful-build contamination, linked-object leakage, cancellation and scan-to-copy replacement tests must prevent a complete active receipt and identify the affected member.
- [x] 3.2 Bind the checked immutable runtime bytes to the complete receipt and preserve independent ordinary package verification; focused cache/packaging tests cover source-local explicit input, stale managed selection, unchanged supplier compatibility and final installed path/hash reconciliation without branded-byte sanitization claims.
- [x] 3.3 Build a real Desktop ZIP with a built app, extract to a different spaces/non-ASCII path and launch offline with author locations unavailable, install content read-only and no ambient development tools; observe rendered startup, normal shutdown, unchanged installed hashes and no surviving owned children, recording exact commands and unavailable hardware/runtime evidence.
- [x] 3.4 Run targeted affected control-panel/Desktop tests, rebuilt native host tests and real-built-artifact gate tests, then submit existing integration/native CI on the exact implementation head without changing parallel-owned workflow files; document results and limitations, stop test-owned apps/servers, and report without waiting for CI or claiming full-suite/local hardware acceptance.

## Workflow follow-up

- Plan approval was received before implementation. Integration/native CI is submitted on the final implementation head; pending CI is not a native pass.
- C2b.2 separately completes genuinely neutral host/supervisor/provider/ABI/config artifacts, end-user names/text/resources and built-app/default offline native Desktop source export, using the proposed naming/configuration table in design.md.
- C2c separately implements authenticated published-content mesh. First-run prerequisites and destination-path settings stay with their parallel owners.
- Real private-provider package regeneration and calibrated hardware/target installation acceptance require their owners; a public native smoke test is not a substitute.
- Preserve the existing content gates and immutable output checks throughout; agents do not mark this PR ready or merge it.
