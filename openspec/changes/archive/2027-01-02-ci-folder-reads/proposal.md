# Proposal

## Why

A test that reads a folder, a built path or a page without importing it never appeared in a pull request's first run, so a change that broke it reached main with green checks. Three merges on January 1 broke such tests (#886, #907, #919).

## What Changes

- `.delivery/ci.json` gains a `reads` map from each test file that lists folders or reads files by path to the repository paths it reads. A change to one of those paths selects the test in the first run, within the first-run minute limit.
- Every test file that calls `readdir`, `opendir` or `glob` has an entry, an empty list when it lists only its own scratch folders. The shared planner fails a plan when one is missing.
- The Node tests job declares its measured duration, so a first run that newly reaches it counts it against the limit.
- The control-panel duration map is refreshed from the full run of January 2, so files added since December 30 are no longer counted at the median.
