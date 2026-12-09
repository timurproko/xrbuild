## 1. The root search runs on worker threads with the same windows

- [ ] 1.1 Move the window rules (size, overlap, decodings, matcher) into `portable-scan.ts` and scan a file's windows by positional reads, inline for files of at most 4 MiB and on a lazily started worker pool otherwise.
- [ ] 1.2 Stop the pool on cancellation and on a worker error, with the cancellation reason or the error, and close the file only after every worker read has ended.
- [ ] 1.3 Test old-path (the previous streaming loop, kept in the test) against new-path verdicts for roots at window boundaries in each decoding, through the pool and inline, and the cancellation test through the pool.

## 2. Verified files of the previous runtime are not scanned again

- [ ] 2.1 Add `PORTABLE_VERIFIER` and `portableVerificationKey(roots)` (verifier version, roots, reviewed supplier hashes), with a guard test that records the hash of the rule files.
- [ ] 2.2 Record `portableCheck` in the complete host receipt, and return it with the re-hashed file list of the previous runtime from `reusableHostRuntime`.
- [ ] 2.3 Skip both scans in `verifyPortableNativeRuntime` for a file whose path and hash equal a verified file under an equal key, keep the final re-hash of every file, and log how many files were reused.
- [ ] 2.4 Keep an unchanged runtime only when its `portableCheck` equals the current key.
- [ ] 2.5 Test reuse, changed bytes, other roots, another verifier version, another reviewed table, a tampered previous runtime and a receipt without `portableCheck`.

## 3. The producer pin and the measurements are recorded

- [ ] 3.1 Re-pin `REVIEWED_PREREQUISITE_PRODUCER` with a review note.
- [ ] 3.2 Run the rebuild benchmark before and after and record `host portable verification` and case 5 in `design.md`.
