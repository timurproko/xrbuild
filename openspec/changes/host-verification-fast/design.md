## Context

`verifyPortableNativeRuntime` (`portable-native.ts`) runs on every new `r-*` runtime a host rebuild publishes. For each
selected `.exe`/`.dll` it runs `scanDeliveryFile` (tool-name marker and path candidates; a path fails the file unless
its hash is in `REVIEWED_RUNTIME_PATH_HASHES`), then `nativeBuildRootLeak` (every 1 MiB window, with an overlap of at
least 16 KiB, decoded as UTF-8, latin1 and UTF-16LE at both alignments, searched by `containsProtectedAuthorPath` for
the five roots `host-build.ts` passes), then re-hashes the file against the plan.

The investigation (task `host-verification-cost`, on an existing runtime with the CEF files of a current build) timed
29.8 s for `nativeBuildRootLeak`, 26.3 s of it on `libcef.dll`, 2.05 s for `scanDeliveryFile` and 0.47 s for the
re-hash. The cost is CPU inside the matcher; a few windows of `libcef.dll` cost seconds each.

## Goals / Non-Goals

**Goals:** the same verdict for every runtime, in much less time, for a host source edit (the common case) and for a
first build or a dependency bump.

**Non-Goals:** changing the matcher (`containsProtectedAuthorPath`), the marker scan, the decodings, the window size or
overlap, the file selection, the delivery gates or the supplier reviews. Making the matcher itself cheaper (option C
of the investigation) is left out: proving it unchanged is hard.

## Decisions

### D1. Reuse is keyed by what the verdict depends on

A file's verdict depends on its bytes, its relative path (the reviewed-hash lookup), the roots, the reviewed-hash table
and the rule code. So:

- `portableVerificationKey(roots)` = SHA-256 of `{ verifier: PORTABLE_VERIFIER, roots, reviewed }`, where `roots` is the
  exact list passed (order included) and `reviewed` is `REVIEWED_RUNTIME_PATH_HASHES` as sorted entries.
- A complete host receipt records it as `portableCheck`, next to `output` and `portableOutput`. Receipt `version` stays
  2: older readers ignore the field, and a receipt without it (or with a malformed one) simply gives no reuse.
- `reusableHostRuntime` already re-hashes every file of the previous runtime and compares the result with the receipt's
  `portableOutput`. It now also returns that freshly computed `(relative, hash)` list and `portableCheck`. The list is
  therefore the previous runtime's actual bytes, bound to the receipt that says they were verified.
- `verifyPortableNativeRuntime(runtime, roots, signal, previous)` skips `scanDeliveryFile` and `nativeBuildRootLeak`
  for a member only when `previous.check === portableVerificationKey(roots)` and the previous list holds the same
  relative path with the same hash as the member's plan hash, which is the SHA-256 of the new file's bytes. The final
  `digest(file) === member.hash` check runs for every member, reused or not, as before.
- Trust: this trusts the receipt exactly as far as the existing kept-runtime shortcut (#155) already does, which keeps
  a whole runtime without scanning on the same receipt. The receipt is written only by `writeHostReceipt` after
  verification (or by the shortcut, which now carries the same key, see D4).

### D2. A verifier version with a guard test

`PORTABLE_VERIFIER = 1` lives in `portable-scan.ts`, which also holds the rules: the file selection, the window size
and overlap, the decodings, and the per-file verdict (marker-scan path finding unless reviewed, or a root found).
`PORTABLE_VERIFIER_FILES` lists the files whose code decides a verdict: `portable-scan.ts`, `portable-scan-worker.ts`,
`delivery-scan.ts`, `vendor-path-reviews.ts`, `author-root-backstop.ts`. A guard test (`portable-verifier.test.ts`,
like `embedded-recipe.test.ts`) records the verifier number and the hash of those files (line endings normalized) and
fails when either changes, telling the author to raise `PORTABLE_VERIFIER` if a verdict could differ. Raising it
changes every key, so every file is scanned once again. The reviewed table and the roots are in the key itself, not in
the guard.

### D3. The same windows on worker threads

Window *k* of a file of size *s* is bytes `[max(0, k·1 MiB − overlap), min((k+1)·1 MiB, s))`, which is exactly what the
streaming loop builds from `tail + chunk` (the tail is the last `overlap` bytes of the previous window, so its start is
`max(0, k·1 MiB − overlap)` by induction). `windowLeaks(bytes, roots)` applies the four decodings and the matcher; both
the calling thread and the workers call that one function, so a window's verdict cannot differ. The file verdict is
the OR over all windows, which is what the loop's early `return true` computes.

- Files of at most 4 MiB are scanned on the calling thread, window by window, with positional reads: no worker start-up.
- Larger files use a pool created on first need for one verification and closed at its end. Size:
  `min(availableParallelism() − 1, 12)`, at least 1; the investigation measured 12 workers within 0.1 s of 23 on
  `libcef.dll`, and 12 leaves cores for the rest of the machine. Workers are started only as windows need them.
- The calling thread keeps the file open and passes its descriptor; each worker reads its window with
  `fs.readSync(fd, …, position)`. Windows are handed out one at a time to whichever worker is idle (the slowest windows
  are a few seconds each). The first leaking window ends the dispatch; the scan returns only after every worker read
  has returned, so the descriptor is never closed under a reader.
- Cancellation: the signal is checked before each dispatch and on abort the pool's workers are terminated (and awaited)
  before the scan rejects with `signal.reason`, as `throwIfAborted` does today. A worker error, a read error or an
  unexpected exit terminates the pool and rejects with that error.

### D4. The kept-runtime shortcut also compares the key

`rebuildCoreHost` keeps the published runtime when its portable fingerprint equals the new output's. It now also
requires `previous.portableCheck === portableVerificationKey(roots)`, and writes that key into the new receipt. Without
this, a runtime kept across a root change would be recorded as verified for roots it was never searched for, and the
reuse of D1 would inherit that. The roots are computed once in `rebuildCoreHost` for both uses.

### D5. Equivalence is tested against the old loop

The test keeps a verbatim copy of the previous streaming `nativeBuildRootLeak` as the oracle and compares its verdict
with the new one, inline and through a pool forced on for small fixtures, for roots planted at, before and across
window boundaries (`k·1 MiB ± overlap`) in each decoding and alignment, in a file large enough for several windows, and
for clean files. Reuse tests plant a root in an "unchanged" library and verify it under other roots, another verifier
version and another reviewed table: it must be scanned and caught.

## Risks / Trade-offs

- [The guard test fails on unrelated edits of `delivery-scan.ts` or `vendor-path-reviews.ts`] → that is its purpose;
  the author records the new hash with a note, or raises the version.
- [A CPU spike of up to 12 threads during the host step] → the host step runs before plugin compilation, and the spike
  lasts seconds instead of 30 s of one core.
- [Receipt tampering] → no new trust beyond the existing shortcut; a tampered runtime fails the re-hash and gives no
  reuse.
- [Runtimes published before this change] → no `portableCheck`: one full (parallel) scan, and the shortcut publishes a
  new runtime once.

## Migration Plan

None. Old receipts stay valid for running and packaging; they only do not qualify for reuse or for the shortcut.

## Open Questions

None.

## Measured results

To be filled in by task 3.2.
