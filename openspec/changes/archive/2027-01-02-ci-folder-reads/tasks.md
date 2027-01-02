# Tasks

## 1. Declare what folder-reading tests read

- [x] 1.1 Add a `reads` entry for each test file that calls `readdir`, `opendir` or `glob`, and for the draft paths of the runtime entries, server layers, design tokens, portable verifier and Debug Tests tests.
- [x] 1.2 Declare the measured Node tests job duration as `jobs.node.duration_seconds`.

- [x] 1.3 Exclude the reads tests the Node tests job covers from its covers and run them in the Name guard job, which already runs on every pull request.

## 2. Refresh measured durations

- [x] 2.1 Refresh `.delivery/control-panel-durations.json` from the full run of January 2, keeping the committed values for files that run did not measure.
