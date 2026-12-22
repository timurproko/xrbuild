# Design

## Balanced shards instead of `--test-shard`

Node's `--test-shard=N/M` splits the sorted file list by index, so the shard that gets the heavy browser files takes far longer than the rest. Four shards by index gave a slowest shard of 19 min 49 s. The shards here run an explicit list per shard instead.

- `tools/pr-automation/control-panel-shards.json` maps shard `1` to `6` to the test files they run. Its lists were built by greedy longest-first packing of the per-file durations measured in CI run 51191063402, which attributed about 92% of the measured test time to files by test title.
- `tools/pr-automation/control-panel-shards.mjs` prints one shard's list for the workflow step. It also refuses a map that leaves a test file out, lists it twice, names a missing file or has keys other than 1 to N. A new test file therefore fails the shard job until it is added to the map, and it cannot be skipped silently.
- The workflow step runs the list through `tools/test-runner/run.mjs` with the same `--test-concurrency=2`, the same environment and the same setup as before.
- The policy test checks that the map has one entry per matrix shard and that every test file is in exactly one shard.

## Rejected

- Keeping `--test-shard` and renaming files to shift the index split. It depends on file names and does not balance by time.
- A separate job for the heavy files. It adds a job and keeps the wall time of the heavy files unchanged.
