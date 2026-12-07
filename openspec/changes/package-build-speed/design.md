## Context

A real build of a hand-mesh station package took 112 s to resolve, 230 s to stage, 323 s to verify and 410 s in
the target, 261 s of which was the station packager writing its archive. Its closure had 22,900 payload files and
3.96 GB: a CPU mesh runtime of 22,606 files and 1.23 GB, and a tracker payload of 44 files and 2.31 GB. Reading the
code suggested 12 to 14 sequential SHA-256 reads of every mesh byte. This change measured that instead.

### The benchmark

`packages/control-panel/test/fixtures/package-build-bench.ts` generates a closure of the same shape in a disposable
folder and drives the real `buildDelivery` over it, with a store-only archive target standing in for the station
packager. It instruments `node:fs` to attribute every file read to the code path and phase that opened it. Then it
times single passes of the real functions and bench-local prototypes of each candidate on the same tree.

- Closure: 22,917 files and 4.05 GB. The mesh runtime is 22,606 files and 1.29 GB (22,580 small files and 25 large
  ones), nested 16 directories deep like a user-home runtime generation. The tracker is 44 files and 2.42 GB, the host
  runtime 63 files and 0.29 GB, and the app 201 files and 0.05 GB. Both owners use the declared prerequisite graph.
- Bytes are random with the high bit set, so content scans find nothing but still read every byte.
- Run: `XRB_BENCH_ROOT=<new empty folder> node packages/control-panel/test/fixtures/package-build-bench.ts`. It takes
  about 29 minutes on one core at below-normal priority, with peak disk use of about 5x the closure (about 20 GB). It
  deletes its data afterwards. `XRB_BENCH_SCALE=0.02` gives a 20-second smoke run.
- Machine: 24 logical processors, 68 GB of memory, an NVMe SSD, Windows 11 with Defender real-time protection on,
  Node 24.22. The tree fits in the page cache, so every pass after generation is a warm-cache read.
- Tracing cost: at 2% scale the traced run took 19.6 s and an untraced run 19.1 s (`XRB_BENCH_CLEAN=1`).

## Measurements

### Phases: benchmark against the real build

| Phase | Real build | Benchmark | Reads per closure byte (measured) | File opens (measured) | `lstat` calls (measured) |
| --- | ---: | ---: | ---: | ---: | ---: |
| resolve | 112 s | 113 s | 1.34 | 46,773 | 2,112,748 |
| stage | 230 s | 362 s | 8.17 | 206,540 | 4,656,036 |
| verify | 323 s | 141 s | 3.00 | 68,755 | 1,551,251 |
| target | 410 s | 138 s | 9.00 | 91,677 | 2,365,532 |
| total | 1,075 s | 755 s | 21.5 | 413,745 | 10,685,567 |

The benchmark's target includes 37 s for the stand-in archive writer; the real station packager's 261 s is not in
scope here. The real verify phase reviewed supplier paths, which runs the detailed scan with author-root checks.
The synthetic closure has no reviewed files, so its verify phase is lighter. The real stage phase was faster than
the benchmark's: its mesh runtime may be shallower, or its files may be scanned faster by Defender.

### What one pass costs: per file, not per byte

| Single pass, sequential, real function | Mesh runtime: 22,607 files, 1.29 GB | Tracker: 44 files, 2.42 GB |
| --- | ---: | ---: |
| `digest()` per file | 29.3 s | 2.1 s |
| read only, no hash | 13.6 s | 2.0 s |
| `plainPath()` only (an `lstat` of each of 16 ancestors) | 11.7 s | 0.02 s |
| `stat` only (size, times, file id) | 0.9 s | 0.0 s |
| `scanDeliveryFile()` | 23.0 s | 6.3 s |
| SHA-256 of memory, 1.07 GB, no I/O | 0.27 s | |

A `digest()` costs about 1.3 ms per file plus 0.86 s per GB. The tracker's 2.4 GB hash in 2 s; the mesh runtime's
22,607 small files take 29 s. One `lstat` costs about 32 microseconds, and the build makes 466 of them per file. That
puts the path checks at an estimated 345 s of the benchmark's 755 s. The estimate is taken from the isolated
`plainPath` pass; `lstat` calls were counted but not timed one by one. Open, read and close of the file handles took
194 s of the 755 s in total. The rest is directory walks, globbing and per-file checks.

### Sub-steps of each phase

The sub-step times are single isolated passes of the real function on the same tree; the counts per phase come from
the attributed trace. The sums land within 10% of each measured phase time.

| Phase | Sub-step (real code path) | Passes over the mesh runtime | Seconds |
| --- | --- | ---: | ---: |
| resolve | `readPluginPayload`: walk, glob and digest each runtime file | 1 | 49 |
| resolve | `resolveMeshRuntime({ verify })`: full runtime inventory against the receipt, plus 3 fingerprints of the plugin source (0.4 s each) | 1 | 34 |
| resolve | `assertPackageDestination(out)` and `(workDir)`: a `plainPath` of every source file, twice | 0 (paths only) | ~23 (estimate) |
| resolve | `resolvePrerequisites`: `stat(plainPath())` of every payload file | 0 (paths only) | ~12 (estimate) |
| stage | `copyContent`: digest source, stream copy, digest target, digest source | 4 (3 source reads, 1 target read) | 147 mesh, ~160 all |
| stage | `closure.prerequisites.verify()` **and** `verifyMeshPackage` → `mesh.prerequisites.verify()`: the same object, verified twice; each re-runs `readPluginPayload` for mesh and tracker | 2 | ~102 |
| stage | `verifyMeshPackage` → `verifyRuntime`: full runtime inventory again | 1 | 34 |
| stage | `verifyContent`: digest every source again | 1 | 32 mesh, ~34 all |
| stage | `portableClosureSummary`: digest every staged file | 1 | ~31 |
| stage | `assertPackageDestination(folder)`: every source path | 0 (paths only) | ~12 (estimate) |
| verify | `deliveryFindings`: digest and scan each staged file | 2 | 73 |
| verify | `stagedContentFingerprint`: walk and digest the staged tree | 1 | 48 |
| target | `checkTrees` before the packager, after it, and after reconciliation: 3 full fingerprints | 3 | ~75 to 90 |
| target | packager stand-in, `reconcileArtifact`, artifact digests, `publishArtifact` copy and digest | 1 tree, 4 artifact | ~55 |

Each mesh byte is read 22 times: 2 in resolve, 9 in staging, 3 in verify and 8 in the target. The target's 8 are
3 fingerprints, the packager, reading the archive for reconciliation, 2 artifact digests and the publish copy.

### Candidates, measured on the mesh runtime (22,606 files, 1.29 GB)

| Candidate | Current | Candidate | Gain |
| --- | ---: | ---: | ---: |
| (a) hash while copying, then 1 target digest, sequential | `copyContent` 146.5 s | 82.6 s | -64 s (44%) |
| (a)+(c) the same in a pool of 4 | 146.5 s | 25.4 s | -121 s (83%) |
| (c) `digest()` in a pool of 2 / 4 | 29.3 s | 14.4 s / 8.4 s | 2.0x / 3.5x |
| (c) `scanDeliveryFile()` in a pool of 4 | 23.0 s | 9.8 s | 2.3x |
| (c) tracker `digest()` / scan in a pool of 4 (44 large files) | 2.1 s / 6.3 s | 1.2 s / 6.4 s | little; the scan runs at 0.38 GB/s on one core |
| (b) size, times and file id instead of a re-hash (not approved) | `verifyContent` 31.6 s, `readPluginPayload` 49 s, inventory 34 s | 13.3 s (11.7 s of it is `plainPath`) | -18 to -36 s per pass |
| (d1) verify the shared prerequisite graph once | 2 runs | 1 run | ~-51 s |
| (d2) check each ancestor directory once per pass | 466 `lstat` calls per file | ~20 per file and pass (estimate) | most of ~345 s (estimate) |
| (d3) check destination overlap by source root, not per file | 3 walks | 3 root checks | ~-35 s (estimate) |
| (d4) fingerprint from the verify pass's digests | 1 extra full pass | 0 | ~-48 s, and closes a gap |

Without a candidate's code there is no measured gain for d2 and d3; their estimates come from the isolated
`plainPath` pass. Combinations were not measured; the benchmark is re-run after each step.

## Which check catches what today

**T1: a source changes between resolution and the end of staging.**

- Every `digest()` compares size, mtime and link count before and after its read (a change during that one read).
- In resolve, the mesh plugin source (at most 64 MB) is fingerprinted by content before and after resolution.
  The runtime generation is hashed in full and compared with its receipt. Every graph payload file is hashed and
  compared with the receipt hash or its dependency pin.
- In staging: `copyContent` digests each source before and after its copy. `verifyContent` digests every source again
  after all copies. `prerequisites.verify()` re-hashes declarations and payload manifests and re-runs the payload
  read (membership and content), today twice. `verifyMeshPackage` re-fingerprints the plugin source and re-hashes the
  whole runtime against the receipt. Legacy providers re-read their inventory, the icon is digested again, and
  target-machine declarations are re-checked.
- In verify, the sources of reviewed supplier files are re-hashed before and after the scan.
- After staging, sources are no longer used. The package is made only from the staged copy.

**T2: a staged file changes between phases.**

- Staging digests each copy after writing it, and `portableClosureSummary` re-digests every staged file against
  the inventory.
- Verify digests each staged file against the declared inventory and digests reviewed files twice. It then computes
  the tree fingerprint from a new walk and digest.
- The target compares the fingerprint before the packager, after it, and after reconciliation.
- **Gap today:** the fingerprint is computed fresh at the end of verify; nothing compares it with the declared
  inventory. A file changed after the leak gate read it but before the fingerprint pass is frozen into the
  fingerprint. Only archive reconciliation catches it, and only for targets with an artifact adapter. A
  desktop-folder or legacy target ships it.

**T3: a target changes its input tree.**

- Target access refuses writes by the target's JavaScript to the tree roots. Native tools run as trusted,
  same-user code, not in a sandbox.
- The content fingerprint after the packager and after reconciliation catches any change to the tree.
- For artifact targets, reconciliation proves every installed file in the archive by SHA-256 against the closure
  inventory. The artifact is digested before and after inspection, and the publish copy hashes while copying and is
  digested again.

## Decisions

1. **d1, d3 first; no guarantee changes.** Verify the shared prerequisite graph once: `verifyMeshPackage` skips
   `prerequisites.verify()` when staging already ran it on the same object. Check destination overlap on the
   distinct source roots; per file only for a file whose source lies outside every listed root.
2. **d2: check ancestors once per pass.** A pass remembers the directories it has already checked and still
   `lstat`s each file and checks the opened handle (`nlink`, regular file, unchanged size and mtime). It re-checks
   the remembered directories when it ends. *Weaker:* a directory swapped for a junction and back within one pass,
   between two files, is not seen. Today that window is the time between a file's own `plainPath` and its open, so
   the race already exists but is shorter. The handle checks and content hashes are unchanged.
3. **d4: build the fingerprint from the leak gate's digests.** Hash the sorted (path, declared SHA-256) list once
   every staged file has matched the declared inventory and the walk found no extra entry. *Stronger:* a file
   changed after the gate read it no longer matches the fingerprint, and the target's first content check refuses
   it.
4. **(a) hash while copying.** One read of the source feeds both the hash and the write. The source handle's size
   and mtime are compared before and after, and the hash must equal the resolved SHA-256. Then the staged copy is
   digested once. T1: the per-file check of a source during its copy becomes a metadata check. *Weaker:* a source
   rewritten in place during its own copy, keeping its size and mtime, is not caught there. `verifyContent` still
   catches it by content after all copies, unless decision 6 replaces that pass. The staged bytes are still proven
   by content against the resolved hash, as today.
5. **(c) bounded pool.** Digest, copy and scan passes run with at most 4 files in flight by default. Results are
   collected by index and folded in inventory order. The error reported is the one from the lowest-index failing
   file, so messages match sequential runs. The build's abort signal stops all workers and waits for open handles to
   close. Fingerprints are hashed in sorted order after collection. No check is removed and no guarantee changes.
   *Risk:* more disk and CPU load while other panel jobs run. The width is a constant, not adaptive.
6. **(b) metadata reuse: not approved.** Recording size, times and file id and comparing them instead of
   re-hashing was proposed for the end-of-staging source re-checks (b1), the closure summary (b2) and the target's
   checks before the packager and after reconciliation (b3). The person did not approve any part. Every check that
   is a content check today stays one: the second payload read, the runtime inventory against its receipt,
   `verifyContent`, the closure-summary digests and all three target tree checks. They become faster only through
   d2, d4 and (c).
7. **Pool width.** A fixed width of 4. Measured on the mesh runtime, a pool of 2 gave 2.0x and a pool of 4 gave
   3.5x, so a lower width is not nearly as fast.
8. **Each step is measured.** The benchmark is re-run after each step on top of the progress-reporting work, and
   the measured phase times are recorded here, with the progress callbacks still reporting per file.

## Expected saving

These were the estimates from the single-pass measurements before implementation; the measured result follows below:

| Step | Benchmark build (755 s) | Guarantee |
| --- | ---: | --- |
| 1. d1 and d3 | about -85 s | unchanged |
| 2. d2 | about -200 to -300 s | junction swap within one pass |
| 3. d4 | about -40 s | stronger |
| 4. (a) | about -70 s | per-copy source check by metadata |
| 5. (c), width 4 | the remaining digest and scan passes about 2.5 to 3.5x faster | unchanged |
| (b) | not approved | content checks stay |

With steps 1 to 5, the benchmark build should fall from about 755 s to about 150 to 250 s. For the real build, that is
from about 814 s to about 250 to 350 s before the archive writer, which this change does not touch.

## Measured saving, step by step

Re-measured on top of the progress-reporting branch (#142), one full benchmark build per step, at below-normal
priority, warm cache, Defender on. The base is 671 s rather than 755 s because #142 already changes these passes.

| Step (commit) | Total | Resolve | Stage | Verify | Target | `lstat` calls | Reads per closure byte |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Base, #142 head | 671 s | 103 s | 281 s | 116 s | 114 s | 10.69 M | 21.5 |
| 1. d1 and d3 | 625 s | 77 s | 228 s | 133 s | 124 s | 8.79 M | 20.6 |
| 2. d2 | 463 s | 59 s | 188 s | 88 s | 86 s | 1.14 M | 20.6 |
| 3. d4 | 378 s | 51 s | 164 s | 56 s | 72 s | 1.06 M | 19.6 |
| 4. (a) | 334 s | 49 s | 125 s | 54 s | 72 s | 1.03 M | 17.6 |
| 5. (c), width 4 | 184 s | 22 s | 55 s | 30 s | 53 s | 1.04 M | 17.6 |

Target includes the stand-in packager (31 to 38 s in every run). Run-to-run noise is about 10 to 15 % per pass: step
1's verify phase rose only because its fingerprint pass happened to run slower (56 s against 39 s), and step 1 does not
touch verify. The first step 4 run was invalid because the machine slept during it; the table shows its re-run.

The remaining reads are the content checks that stay content checks: three full checks of the staged tree around the
packager (9 reads per byte in target), the leak gate, staging's copy check, and resolve's payload and mesh checks.

## Basing on the progress and versioned-folder work

The unmerged feature branch adds a progress reporter inside the copy, inventory and verify passes and versioned
build folders, in the same files. This plan's branch so far adds only the benchmark and this change. After the
plan is approved, wait until that branch's pull request is open. Then rebase this branch onto it, or onto the
default branch once it has merged, and implement every step on top of its progress calls. The shared pool and the
hash-while-copy helper take that progress callback, including its pending change to the reporting cadence, so passes keep reporting per file. If the benchmark's
instrumentation conflicts with the progress module, it is updated then.

## Risks / Trade-offs

- The benchmark runs with a warm cache on one machine with Defender on. A cold cache or a slower disk shifts cost
  towards bytes, and (c) helps less on a spinning disk.
- The station packager's archive writing (261 s of the real build) is untouched.
- The real verify phase reviews supplier paths, which the synthetic closure lacks; (c) on scans should help it
  most, but that is not measured.
