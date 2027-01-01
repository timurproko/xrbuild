## Why

In a full run, one control-panel group reached its 30-minute job limit and was cancelled, and GitHub kept no log for
it, so nobody could tell which file stalled. The per-file deadline stopped timing a file once its process exited, but
Node's test runner finishes a file only when its output closes too. A detached process the file started can keep that
output open, and the group then waits unseen until the job limit. Node tests also printed `Could not record test
process … EPERM … rename .xrb-run.json` three times in that run.

## What Changes

- The file deadline runs until Node's test runner has finished with the file. At the deadline it ends the file's
  process as before, or, when that has exited, the processes it left running, and the log and the failed-file record
  name the file and each process it ended.
- Each control-panel group's test step has a 26-minute limit under the 30-minute job limit, so a stalled group fails
  its step, the steps after it upload the failed tests and the job keeps its log.
- A test run retries, for up to two seconds, recording its test process in its run marker while another run's sweep
  has that marker open, instead of failing with EPERM.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: when a control-panel file's deadline ends, what it ends and names, and the group step's limit.

## Impact

`tools/test-runner` (the file deadline, a reporter Node's test coordinator loads, the process listing and the run
marker) and their tests, the control-panel job in `.github/workflows/ci.yml`, and `docs/ci-build-gates.md`. Test files
and their results do not change.
