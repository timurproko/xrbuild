# Design

## Context

Opened by nightly triage from the completed run's latest attempt. The workflow did not edit the default branch.

## Decisions

- To be written once the cause is known: what failed, why, and the smallest safe fix.

## Evidence

Nightly `CI` on the default branch failed at 37f063c: https://github.com/timurproko/xrbuild/actions/runs/53111785930

### Control-panel tests 5/6

Failed step: Run the group's control-panel test files

Failing tests:
- a development panel starts an unassigned installed package in the real profile's Local AppData
- packages\control-panel\test\host-launch-reports.test.ts

```text
✖ a development panel starts an unassigned installed package in the real profile's Local AppData (985.5625ms)
✖ packages\control-panel\test\host-launch-reports.test.ts (480145.3371ms)
✖ failing tests:
...
  include-hidden-files: false
  archive: true
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
With the provided path, there will be 1 file uploaded
Artifact name is valid!
Root directory input is valid!
Uploading artifact: ci-footprints-part-control-panel-5.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 209850
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is b2a1b9cd46c6bb5e431c8de344b7af214270bfdf75977a88a28be59bdcc3f2a2
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-5 successfully finalized. Artifact ID 18390134905
Artifact ci-footprints-part-control-panel-5 has been successfully uploaded! Final size is 209850 bytes. Artifact ID is 18390134905
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/53111785930/artifacts/18390134905
##[end-action id=__timurproko_MyWorkflows_2.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1689]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows_2.__run]
##[group]Run exit 1
exit 1
shell: C:\Program Files\Git\bin\bash.EXE --noprofile --norc -e -o pipefail {0}
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
##[error]Process completed with exit code 1.
```

### Control-panel tests 2/6

Failed step: Run the group's control-panel test files

Failing tests:
- Run reads Launching from the press until the app draws, then Running, also after an earlier run

```text
✖ Run reads Launching from the press until the app draws, then Running, also after an earlier run (18184.5987ms)
✖ failing tests:
...
  include-hidden-files: false
  archive: true
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
With the provided path, there will be 1 file uploaded
Artifact name is valid!
Root directory input is valid!
Uploading artifact: ci-footprints-part-control-panel-2.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 276151
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 4de749977e5ea431ae4ab5f2fb05b378b0785b228f8f916daf02d492b3deacab
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-2 successfully finalized. Artifact ID 18390642940
Artifact ci-footprints-part-control-panel-2 has been successfully uploaded! Final size is 276151 bytes. Artifact ID is 18390642940
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/53111785930/artifacts/18390642940
##[end-action id=__timurproko_MyWorkflows_2.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1900]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows_2.__run]
##[group]Run exit 1
exit 1
shell: C:\Program Files\Git\bin\bash.EXE --noprofile --norc -e -o pipefail {0}
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
##[error]Process completed with exit code 1.
```

### Merges since the last green night (93c0ab1)

- 37f063c2 fix(panel): keep each Apps row's icon source as the app's own
- 0d1b2410 refactor(panel): move the browser build and packaging ports into their features
- d7eb42bd feat(debug-tests): measure Foveation in Headset Render variants
- 128750ee refactor(panel): move the run launch core into the run feature
- f9c22d5d fix(panel): repeat the clean Stop until the host exits
- 3ad4285e fix(debug-tests): read a run without a valid reading as incomplete
- dd0ea908 fix(panel): name the system error when the app folder cannot be read
- 0afa9c9e fix(panel): stack Design and keep narrow sidebars above an open drawer
- f1bf1297 fix(panel): keep Apps sidebar rows steady during refresh
- 3bdb7d08 refactor(pc-checks): remove the console check scripts
- 68282f1d perf(panel): show the updated XR Build page sooner and keep the drawer tab through a restart
- 05839cc7 fix(test): wait for the Launcher's first app list before its tests press it
- 5a64e57e fix(debug-tests): fail a run whose own result is broken
- 84189e9c fix(panel): fit Settings, Plugins and Apps in narrow windows
- bebcafc5 chore(deps): move the control panel to Vite 8.4.6
- 0ecab902 feat(debug): show the step count and substep dots, and enlarge Next and Stop test
- 903b32d7 fix(update): end what a cancelled remote check left suspended
- 22382bde fix(test): wait for the viewer's picture before reading its edge
- 7a345ca1 chore(deps): move TypeScript to 7.1.2 for type checks
- 5b5ddabe test(panel): bring four panel tests in step with the stacked Apps page and scan-free settings saves
- 11d1c0b3 fix: end cancels a suspended leftover holds and steady five rare tests
- 19e3ae5d fix(test): name what a page still waits for and keep PC reads out of the Debug photo test
- 8ed86157 perf(panel): reuse validated component fingerprints
- ed4eed92 fix(test): wipe idle runs whose refused process id has exited
- aeca69f5 fix(recordings): line the viewer header up with the narrow-window header
- 4cae45fd feat(debug-tests): keep each run's files in one folder and report Recorder results
- 80a0cf00 test(panel): hold encoded run route literals to their plain route's discovery
- 9bbc96f8 fix(panel): polish Debug durations and panel coverage
- 597b8bc7 test(recorded-input): keep the max-duration mixed clip's pinch current until the test reads it
- fcef2f64 fix(test): clear old fallback scratch leftovers and preview profiles

### Bisect

- `packages/control-panel/test/dev-installed-package.test.ts`: fails at the last green night too (the command may not work in this environment)
- `packages/control-panel/test/host-launch-reports.test.ts`: stopped: the 40 minute budget ran out
- `packages/control-panel/test/run-status-order-browser.test.ts`: stopped: the 40 minute budget ran out
