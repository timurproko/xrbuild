## 1. Turn wait comparison check in the PC checks script

- [x] 1.1 Add the `turn` check as menu number 6 with its step count, and let `--seconds` set its recording length.
- [x] 1.2 Before recording, check the panel's host and hand tracker builds, the Ascendis build and that the workspace's `bench:hands` has the `turn` command, stopping with the step to take.
- [x] 1.3 Record the cameras with the record check's prompts, then run `bench:hands turn` on the recording for TensorRT and CUDA, logging each run as it starts.
- [x] 1.4 Write the comparison table, each run's rates and turn wait totals, the verdict per engine and each run's report into the check's log.
- [x] 1.5 Test the check's selection, results and stops against a stand-in `bench:hands`, and list the check in `docs/pc-checks.md`.
