# Tasks

## 1. Exact independently pinned file reviews across generation and resolution

- [x] 1.1 Add shared dependency lookup/projection semantics and align identity handling with the existing declaration/lock contract; cover dotted IDs, identity boundaries, duplicate/unknown IDs and exact `lock[dest]` lookup with focused tests.
- [x] 1.2 Add singleton file-kind payload selection and generator/resolver mapping with exact basename checks, containment and regular-file validation; cover valid file pins, missing/wrong pins, sibling/nested/directory refusal and unchanged directory/archive behavior.
- [x] 1.3 Preserve original-file and metadata rechecks and existing prepared-generation review proofs; cover ordinary and prepared single-file review provenance and changed metadata in resolver tests.
- [x] 1.4 Document the file-kind basename mapping, single destination lock entry and unchanged review restrictions in supplier-review and payload documentation; verify examples match the generator and payload tests.

## 2. File-review safety through real Build staging and delivery consumers

- [x] 2.1 Extend the real Build fixture with independently locked file dependencies and dotted version IDs; add generator-to-Build positive tests proving exact bytes and selected membership in ordinary Desktop delivery, including inline/sidecar cases and one supplier pin copied to two loader destinations with separate exact review records for generic redistributable-runtime file and directory pins.
- [x] 2.2 Add real Build negatives for wrong hash, additional/missing findings, wrong count/digest, unused review, wrong-file/same-bytes sibling/nested/directory mappings; assert target non-entry and previous-output preservation.
- [x] 2.3 Add exact-reviewed file-kind negatives for protected author paths, credential/key content, key/dot filenames and raw-byte author-root fingerprints; retain all existing backstop and gate tests, rerun the 1,728-case matrix and earlier reviewer probes, and retain the current backstop if the common-word false positive cannot safely be removed.
- [x] 2.4 Cover prepared-copy and native-source file-kind mapping through affected real consumers, retaining independent supplier pins, generation proof and destination binding; document any adopter-specific mapping guidance beside the examples.
- [x] 2.5 Run focused generator/resolver/consumer/staging/author-root tests locally with disposable output outside the checkout; verify the existing CI workflow covers the full control-panel and desktop-package suites and dispatch CI on the exact published implementation head if draft events skip them.
