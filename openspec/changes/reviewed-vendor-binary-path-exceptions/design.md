## Context

The gate scans actual staged bytes for ASCII and both alignments of UTF-16 paths and branding, verifies declared hashes/membership, and checks native imports. Its built-in browser-runtime table currently suppresses all path findings only for two exact destination/hash pairs (including a narrow native-export alias). Replacement bytes are already refused. That precedent establishes content-addressed review, not a safe plugin-wide waiver.

The current boolean path detector loses the exact candidate that triggered a finding. Reusing the coarse reason `absolute author path` as an exception selector would also excuse a second, unrelated path. New review matching therefore needs structured internal findings while preserving existing public diagnostics for callers without reviews.

## Goals and non-goals

- Accept only the reviewed upstream path occurrences in an exact, pinned dependency file.
- Refuse stale reviews, new findings, changed bytes, non-member destinations and forged provenance.
- Preserve working package/source behavior and the built-in browser-runtime compatibility table.
- Keep private supplier data outside core and start no device, application or setup process.
- Do not provide legal approval, sanitize/rewrite vendor binaries, authorize distribution, or change native host/packager behavior.

## Declaration and selection

Extend version 2 payload manifests with optional `vendorPathExceptions: { version: 1, files: [...] }`. Each record identifies `dependency` (an existing dependency ID), optional `dependencyPath` (mandatory original supplier file mapping for a prepared copy), `path` (the exact manifest-relative destination after its `to` mapping), lowercase `sha256`, a nonempty `reason`, and `findings: { count, sha256 }`. The findings digest covers the sorted, deduplicated exact upstream path occurrences, including value, encoding and byte offset. There are no wildcard paths, regular expressions, arbitrary gate reasons or all-findings switches.

Keep embedded lists and payload manifests within 64 KiB. An owner-relative `.json` sidecar may instead hold the review list, bounded at 1 MiB and 4096 records, with its exact input hash rechecked alongside pins. Bound generator mappings/coarse catalogues at 1 MiB and 4096 records too. Findings per file remain capped at 65536, path candidates at the scanner's bounded length and reasons at 300 characters. Reject unknown keys/versions, malformed hashes, duplicate destinations and sensitive metadata. Declaration text is a verification input, not a file copied into portable output. Provide an explicit generator which scans actual independently pinned files, writes the compact declaration and a separate complete occurrence audit for review, refuses unsafe findings, and never modifies pins or implies approval. Hundreds of findings remain exact without hand-maintained per-occurrence JSON.

Selection is local to the payload actually resolved. Every record in a selected payload must be consumed; unmatched records in an unselected payload are not loaded. This permits profile-specific manifests without allowing stale records in the chosen closure.

## Trust model and third-party eligibility

The selected plugin/dependency maintainer may propose an exception in that owner's repository. The owner/reviewer approves the versioned declaration together with independently locked dependency bytes and supplier provenance. Review means inspecting the actual full set of path findings, confirming those strings belong to a publisher build rather than this author's environment, recording why retention is acceptable, and checking redistribution/notices separately. A reason is an auditable statement, not an automated proof of human review or legal rights.

Pins prove byte identity, not supplier authorship. Trusted repository review establishes that a dependency is third-party; a malicious trusted maintainer can lie about provenance just as they can alter pins. Document this limit explicitly: this mechanism is not a sandbox for hostile plugin maintainers. Do not claim that a manifest boolean or an archive extraction stamp independently proves origin.

Core eligibility is narrower than that human trust: a selected `dependency:<id>` entry, or a receipt-verified prepared copy with an explicit original supplier-file mapping, must resolve against that owner's dependency declaration and an independently matching per-file lock hash to mint a review capability. Archive-wide pins/extraction stamps alone are insufficient for this privilege. Plugin `bin`, plugin source, app files and author-built binaries are ineligible even if someone supplies their digest. A prepared-generation receipt is not a supplier pin. Prepared copies require the checked receipt and an explicit `dependencyPath` whose independently present supplier bytes and per-file pin match the prepared bytes; the resolver carries that exact identity and mapping. Otherwise they must use explicit dependency-backed payload entries or remain blocked.

## Provenance and consumer seam

A new gate-support module issues opaque, non-serializable capabilities after payload validation. Bind owner, selected manifest identity, dependency source, per-file pin, exact content hash, reviewed findings and destination mapping. Recheck source/pins/declaration and staged bytes at the existing resolution/staging/verification boundaries. Reject structural lookalikes, reused capabilities for another build/file, replacement bytes and arbitrary remaps.

The gate accepts an optional final review-context argument without breaking existing positional callers. The context is bound to the exact staged inventory/build, not a process-global hash allowlist. Missing context never triggers discovery of exceptions from staged files, environment variables or other workspaces. Source exports require an explicit one-to-one mapping issued from the checked native staging context; prefixes and basenames alone never convey privilege.

PR 111 is merged and its consumer base is integrated with a normal merge, preserving published task history. `prepareDeliveryWithReviews` is an internal producer bridge: ordinary `prepareDelivery` returns only staged target data, while native-source staging also retains original plugin/mesh plans and explicit destination mappings. Both gates create a fresh context for the actual inventory object and protected source/workspace/preparation roots. Mesh binding uses the original mesh plan, not prefix-cloned runtime metadata. Source export explicitly maps every original reviewed path into its final native destination; no proof is minted from serialized staging metadata. Neither contexts nor source plans enter target options or portable output. Shared input hashes are deduplicated only within one verification pass; every before/after scan pass hashes a fresh snapshot.

The generator supports explicit mappings and coarse catalogues of `{ path, sha256, packaged, findings }`. Only packaged path-only findings select files; catalogue hashes must match independent pins and bytes, and exact occurrences are regenerated rather than trusting coarse reasons. Large prepared runtimes use a referenced sidecar outside the generated payload. Adoption requires updating reviewed source declarations before the plugin's supported preparation/receipt refresh. End-to-end tests use actual Desktop Build/archive reconciliation and final native-source staging, including a 618-file prepared runtime.

## Finding matching and immutable prohibitions

Refactor the scanner to collect deterministic internal path candidates with exact value/encoding/byte offset, including chunk boundaries and odd UTF-16 alignment. Deduplicate overlapping stream windows without hiding distinct occurrences. Keep the existing coarse blocking diagnostic for normal callers.

Before applying review relief, validate the capability, actual destination, declared and independently pinned hashes, and the complete reviewed finding set. Excuse only the matched upstream path occurrences. Any additional unreviewed path blocks; missing or changed expected findings also block. A clean file with an exception is a stale-review failure, not success.

Author-owned roots remain unconditionally blocking even if included in a reviewed finding list. The trusted build context supplies canonical and lexical author home, core/workspace, plugin source/bin, dependency and preparation roots; inspect case/slash variants, file URLs, extended Windows/UNC and realpath aliases. Candidate isolation uses platform-invalid terminators, not an allowed-character whitelist: Windows retains every legal directory character, while POSIX terminates only at NUL and preserves literal backslashes/control characters. Normalize entire candidates with explicit drive/UNC or POSIX semantics, considering both literal and URI-decoded spellings. Exact review occurrence representation stays separate and unchanged.

Independently scan raw bytes for every protected root's full spelling, trailing pair of components and nearest distinctive trailing component (generic runtime directories such as bin/lib are combined, not used as standalone identities). Matching is case-insensitive in UTF-8/ASCII, UTF-16LE at both alignments, and partial/full percent encoding with either separator. This byte deny filter never parses a path; scalar identity hits and identities surrounded by punctuation or traversal also block. Size stream overlap from the longest encoded fingerprint, and fail closed on excessive safety inventories. The bounded regex-compilation cache is not a file/hash/provenance allowlist. Such conservative hits cannot be excepted; use path-clean supplier bytes if necessary. Caller-supplied exceptions cannot redefine protected roots or disable either safety layer.

No reviewed finding kind can waive credentials/private-key material, dot-files/directories, sensitive names, forbidden/reserved paths, links, collisions, receipt leakage, undeclared/changed/missing files, unresolved imports or prohibited branding. Keep all existing structural/content checks in their normal path; do not make reviewed binaries skip the scanner. Include negative coverage for secret/key material in an otherwise reviewed binary. Do not broaden temporary host/ABI branding relief or source-export policy.

## Built-in compatibility

Keep the current reviewed browser-runtime destinations/hashes and replacement-byte rejection. Share exact destination/hash comparison utilities where useful, but do not require new plugin declarations, per-file vendor pins or unused-record checks for the built-in compatibility table. Tightening or migrating those existing broad internal exemptions needs its own audited upstream occurrence inventory and is outside this change.

## Validation and rollout

Add focused gate and payload/provenance tests with invented libraries, synthetic valid native fixtures and independent dependency pins. Cover exact success in package/native-source layouts, legacy calls without context, wrong/mutated hashes, extra or missing path occurrences, explicit author-root findings in reviewed bytes, non-pinned/app/source/authored eligibility, forged/remapped/cross-build proofs, unused reviews, hidden/secret/key/branding findings and declaration bounds. Exercise ASCII/UTF-16 alignment/chunk boundaries and unchanged import failures.

Run targeted gate/payload/provenance tests while implementing. Before implementation handoff, run the explicitly requested control-panel and desktop-package package suites, not the repository-wide root suite, and report exact outcomes without weakening checks or waiting for CI. A plan-only handoff runs artifact validation, not application suites.

Actual private exception declarations and the six real dependency reviews stay in their owner's repository. The external report inspected for this plan lists only coarse gate reasons; exact hashes and occurrence inventories must be obtained from the independently pinned inputs before anyone approves those entries. Core synthetic tests are not evidence that those real binaries or a complete hardware package pass.
