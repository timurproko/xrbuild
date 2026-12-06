## 1. Measure package builds with a reproducible benchmark

- [x] 1.1 Add `test/fixtures/package-build-bench.ts`: a disposable synthetic closure of station-package shape driven through `buildDelivery`, with every file read attributed to its code path and phase.
- [x] 1.2 Time single passes of the real hashing, copy and scan functions and bench-local prototypes of each candidate, and record the results in `design.md`.

## 2. Remove duplicate staging work

- [ ] 2.1 Verify the shared prerequisite graph once per staging, with a test that a payload change after the first verification still fails staging.
- [ ] 2.2 Check package destination overlap against distinct source roots, and per file only for sources outside them, with tests.

## 3. Check ancestor directories once per pass

- [ ] 3.1 Add a per-pass path checker that remembers checked directories, still checks each file and its opened handle, and re-checks the directories when the pass ends.
- [ ] 3.2 Use it in the digest, inventory, walk and fingerprint passes, with tests for a linked file and a directory replaced by a junction.

## 4. Fingerprint the verified tree from the leak gate's digests

- [ ] 4.1 Build the tree fingerprint from the sorted declared inventory after every staged file matched it, with a test that a file changed after the gate read it is refused by the target's first check.

## 5. Hash staged files while copying them

- [ ] 5.1 Replace digest-copy-digest-digest in `copyContent` with one hashed copy, a source size and mtime check, and one digest of the copy, with tests for a source changed during and after its copy.

## 6. Run passes in a bounded worker pool

- [ ] 6.1 Add an abortable pool with a fixed width that returns results by index and reports the lowest-index failure.
- [ ] 6.2 Run digest, copy, inventory and scan passes through it, with tests for order, the first error and cancellation.

## 7. Compare file metadata instead of re-hashing where approved

- [ ] 7.1 Record size, times, file id and volume when a file is first hashed, and compare them in the approved re-checks only, with tests for a changed file and for one with restored times.
- [ ] 7.2 Re-run the benchmark and record the final per-phase times in `design.md`.
