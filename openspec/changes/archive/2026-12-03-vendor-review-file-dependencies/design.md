# Design

## Context

See `proposal.md` for motivation. Inspection found three independent `dir`/`archive` restrictions: candidate generation, review resolution and ordinary `dependency:<id>` payload selection. Fixing only the first two would leave real Build broken.

`tools/fetch-deps/fetch-deps.mjs` stores a `file` dependency hash at `lock[dest]`; directory member pins use `lock[dest/relative]`. Archive stamps remain insufficient for per-file review. The dependency lock is a destination-to-hash JSON map, not an identifier-pattern schema. Its fetch/declaration reader imposes no standalone ID regex; review parsing currently invents an alphanumeric-leading, 128-character, no-dot constraint. Payload selection also treats the ID as a relative path even though it is a lookup key.

`vendor-review-consumers.test.ts` already exercises ordinary Desktop Build and native-source export, using `vendor-build.fixture.ts`. The existing opaque proofs, staged inventory binding and gate checks should be reused, not replaced.

## Goals / Non-Goals

**Goals:** Preserve narrow single-file dependency boundaries from independent pin to final staged bytes, with consistent candidate generation and resolution; exercise real Build rather than only direct gate calls.

**Non-Goals:** No changes to fetching scope, pins, archive trust, prepared-generation admission, scan representation, sensitive-name policies, raw-byte author-root checks, target capabilities or redistribution approval. No private supplier fixtures.

## Decisions

### Exact file projection, never directory enumeration

Use one shared dependency projection/lookup helper for generator and resolver, and reuse its semantics in payload selection. A file dependency resolves only `dependencyRoot/dep.dest`, requires a regular unlinked file and `lock[dep.dest]`, and validates containment and portable source/destination paths using existing rules. It must not enumerate the parent directory.

For file dependencies, define `dependencyPath` as the basename of `dep.dest`, relative to its containing directory, and require an exact match when provided. The generator's explicit mapping supplies that basename. Ordinary payload entries may omit `dependencyPath` as today when original selection is unambiguous. Prepared copies must supply it and retain all existing generation and supplier proofs. This avoids adding a dot/self sentinel or admitting a nested path below a file.

Payload inclusion evaluates existing include patterns against a singleton basename inventory; destination `to` retains current behavior. A wildcard may select this one declared file but cannot discover siblings. Selecting a child, another basename or an actual directory fails. Directory/archive mapping stays unchanged. An alternative of wrapping files in artificial directory dependencies is rejected because it expands fetch ownership and selection.

### Identity authority comes from the existing dependency contract

Do not invent a new relaxed regex or claim a nonexistent lock ID schema. Treat IDs as dependency declaration lookup keys, with the contract's actual string semantics, and require a unique exact declaration match. Separate identity handling from source/destination path validation; an ID never becomes a filesystem operand. Keep bounded review inputs and all path validation. Add regression coverage for dots, existing supported identity boundaries, duplicate/unknown IDs and mismatched dependencies. Do not silently introduce a new dependency-format restriction in this fix.

### Existing proof and gate remain authoritative

Issue the same resolver-owned non-serializable capability, retaining metadata and original-file hashes for rechecks. Ordinary and prepared file projections require staged/source/original hash identity. Continue exact destination, positive finding count, finding digest and nonempty reason checks. No file-kind-specific gate bypass is added: existing protected author paths, credentials, keys, dot-files, branding and raw-byte fingerprints still fail, including malicious exact reviews of protected bytes.

### Repeated destinations and redistributable runtimes

Use one review record per exact payload destination, with the same original dependency path/pin permitted in multiple records. Do not add a multi-destination wildcard or schema variant. Each staged copy receives its own proof and finding/hash checks; missing, changed or additional unreviewed copies fail. Cover two loader locations with generic redistributable-runtime fixtures for both independent file pins and directory per-file pins. System-installed files without independent owner pins never qualify; redistribution/notices remain separate.

### Common-component backstop investigation

A root ending in a common word can create a false positive because the current nearest-distinctive-component heuristic does not know every common word. Requiring two components everywhere would remove the intentional scalar-identity protection and is rejected. Retain the current raw-byte policy unless a narrower refinement can preserve the full 1,728-case matrix and both earlier reviewer probes as well as scalar identity detection. Record any retained false positive explicitly; do not make a generic-word or supplier exemption to achieve a passing production build. Cached author-built host paths are outside this change. Investigation reproduced the common-word false positive and confirmed that dropping all single-component matches would lose existing scalar-identity coverage; the backstop is therefore retained unchanged. The original reviewer scripts (3 and 14 cases), full 1,728-case matrix and scalar/chunk-boundary tests remain blocking. Actual independently directory-pinned compiler runtimes generated 20 exact destination reviews from ten original files in a read-only adopter probe; human review and distribution approval are not inferred.

### Real consumer coverage and documentation

Extend neutral fixtures for independently locked file dependencies, including a dotted version ID. Cover generator output consumed through ordinary Build staging and Desktop output, inline/sidecar parity, prepared-copy provenance and native-source mapping where affected. Assert target non-entry and previous-output preservation for wrong hash, extra/missing/count/digest findings, unused reviews, protected author paths, credential/key content, key/dot filenames, wrong-file/sibling/nested/directory mapping and changed metadata. Include an exact-reviewed raw-byte protected-root case so parser behavior cannot hide a backstop regression.

Document the basename mapping, single `dest` pin and unchanged restrictions in `docs/vendor-path-reviews.md` and the payload documentation where needed.

## Risks / Trade-offs

- Parent-directory projection could leak siblings → singleton inventory and negative same-bytes sibling tests; no parent traversal.
- Generator and resolver mappings could drift → shared projection semantics plus candidate-to-Build tests.
- Identity spelling could accidentally become path authority → opaque lookup keys and independent validated filesystem operands.
- New file handling could bypass generation or gate checks → retain opaque proofs and existing scan/context pipeline, with malicious exact-review negatives.
- Local fixture artifacts could cross the task boundary → use the task scratch directory via `XRB_TEST_ROOT` for disposable test output.

## Validation and rollout

After implementation approval, run only focused generator, resolver, consumer, staging and author-root regression tests locally; broad control-panel and desktop-package suites belong to CI under the task's later explicit test rule and shared delivery workflow. Inspect workflow coverage and ensure those suites run on the published implementation head; do not wait for CI before handoff. The initial head contained only planning artifacts; implementation follows explicit approval.

Existing declarations remain compatible. File-kind adopters supply the exact file pin and mapping without repinning or aliases. Rollback removes the added admission path and restores fail-closed rejection of file-kind reviews; it does not change supplier bytes or existing reviews.
