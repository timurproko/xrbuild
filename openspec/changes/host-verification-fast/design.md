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

## Implementation notes

- **An import cycle reaches `portable-scan.ts` from a worker.** The worker module imports the matcher, whose module
  graph leads back to `portable-scan.ts` before `portable-scan-worker.ts` has finished evaluating. So nothing at
  `portable-scan.ts`'s top level reads the worker module's bindings (`PARALLEL_SCAN_BYTES` is a literal), and a comment
  says why.
- **A file's windows are read by position, not streamed.** The test keeps the previous streaming loop verbatim as the
  oracle, so the claim that window *k* is `[max(0, k·1 MiB − overlap), min((k+1)·1 MiB, s))` is checked, not assumed.
  A short read (the file shrank) fails the file as changed; the final re-hash would have failed it too.
- **Errors settle in file order.** A window that fails (a read error, the matcher's oversized-inventory error) and a
  window that leaks both end the dispatch; the scan settles with the first of them in file order, which is the one the
  sequential loop would have met first. A worker that crashes or exits fails the scan.
- **The reviewed-hash allowance takes its table as a parameter** (`portableFileLeaks(..., reviewed)`, defaulting to
  `REVIEWED_RUNTIME_PATH_HASHES`) so a test can show that a reviewed hash still allows a marker-scan path and never a
  root, without a real 285 MB `libcef.dll`.
- **The producer pin** (`REVIEWED_PREREQUISITE_PRODUCER`) was re-reviewed with a note that the recipe's implementation
  changed while its rules did not, and that the kept-runtime shortcut now keeps fewer runtimes, never more.

## Equivalence evidence

- `portable-runtime.test.ts`: for six spellings (UTF-8, latin1 with a non-ASCII root, UTF-8 of that root, UTF-16LE at
  both alignments, percent-encoded) planted across, ending at, starting at and across the overlap start of window edges
  1, 4 and 6 of a 6 MiB file, plus noisy content with and without a root and an empty file, the previous loop, the new
  inline search, the new search on a 3-worker pool and the exported `nativeBuildRootLeak` give the same verdict.
- Reuse: an "unchanged" supplier library (same path and hash) holding a root the record did not search for is scanned
  and caught under other roots, another verifier version, another reviewed table and no recorded key; so are other bytes
  at the path and the same bytes at another path. A host rebuild without `portableCheck`, or with a key the current
  roots and rules do not give, neither keeps nor reuses the runtime (`host-runtime-reuse.test.ts`).
- On the real supplier files of the fetched CEF (`scratch/real-equiv.ts` in the task folder, roots of a real build and
  two paths the suppliers' builds left in the files): previous loop, inline and 12-worker pool agree for `libcef.dll`,
  `dxcompiler.dll`, `vk_swiftshader.dll`, `d3dcompiler_47.dll`, `chrome_elf.dll` and `dxil.dll`, including the two
  files where a root is found. `libcef.dll`: 26.0-33.1 s by the previous loop, 3.1-6.5 s on the pool.

## Measured results

`XRB_BENCH_ROOT=<empty folder> node packages/control-panel/test/fixtures/rebuild-bench.ts`, all five cases, three runs
per case, medians in seconds (Intel Core Ultra 9 275HX, 24 logical cores, Windows 11 10.0.26300, Visual Studio 2022
Build Tools, Node v24.21.0, Microsoft Defender real-time protection off). Before is `225b8c14` (main with #157), after is
`5b06e6bf` (this change, before merging #159). The machine was busier than in earlier benchmarks: runs of one case
varied by up to 40 s (case 5 before) and the before numbers are higher than the ~31 s measured in `rebuild-benchmark`.

| Step | 1 first build | 2 nothing changed | 3 plugin file | 4 app file | 5 host source |
| --- | ---: | ---: | ---: | ---: | ---: |
| **host and plugins** | 243.5 → 230.3 | — | — | — | 74.5 → **18.6** |
| host compile | 193.8 → 199.8 | — | — | — | 10.5 → 8.6 |
| host runtime publication | 3.5 → 2.4 | — | — | — | 3.1 → 1.9 |
| host portable verification | 42.0 → **11.6** | — | — | — | 44.9 → **1.8** |
| **total** | 282.4 → 268.9 | 6.4 → 3.5 | 40.7 → 37.5 | 44.8 → 40.0 | 76.5 → **20.5** |

Per run, `host portable verification` was 42.0, 31.8, 44.9 → 10.9, 11.6, 14.2 s in case 1 (no previous runtime: the
parallel search only) and 34.1, 52.5, 44.9 → 1.8, 1.7, 1.8 s in case 5 (the supplier libraries are reused;
the benchmark does not keep the job's `Portable verification scanned …` line, but 1.8 s is what searching only the
changed executables and re-hashing every file costs). Cases 2-4 do not run the host step; their
differences are machine noise.
