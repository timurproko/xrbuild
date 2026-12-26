## 1. Keeper

- [x] 1.1 Watch app, core, plugin and component folders and debounce checks by 2 s
- [x] 1.2 Start one background job per stale piece in preparation order while the panel is idle, and remember failures until inputs change

## 2. Jobs

- [x] 2.1 Mark jobs as background, cancel them when a person acts, and keep them out of failure cascades and status-bar busy state

## 3. Core copies, restart, setting

- [x] 3.1 Refresh only unedited core copies in the background, with one log line for an edited copy
- [x] 3.2 Use the quiet restart once when a background job requires it
- [x] 3.3 Add the on/off setting with test fixtures off by default

## 4. Tests

- [x] 4.1 Cover the keeper, the job runner's background rules and the panel's idle rebuild, yield, failure memo and setting
