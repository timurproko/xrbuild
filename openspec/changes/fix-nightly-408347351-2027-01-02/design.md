# Design

## Context

Opened by nightly triage from the completed run's latest attempt. The workflow did not edit the default branch.

## Decisions

Each failed job, its cause, the merge that introduced it and what repairs it.

- **Control-panel tests 3/6** (`debug-test-message.test.ts`, "every Debug test question reaches the dialog in short
  words of its own"): the dot-on-tip question (70 and 76 characters) and Live Input's Controllers only question (65)
  that #928 (74d12e9) added ran past the 64 characters the Debug Tests dialog allows. Already repaired on main by #936
  (8f321e0), which shortened them; the test passes on main. No change here.
- **Node tests** (`ci-policy.test.mjs`, "the shared planner keeps checks and chooses only suites whose tests are
  reached"): #932 (5b9ea6d) moved `ci-policy.test.mjs` from Node tests to Name guard while the planner test still
  expected Node tests for a change to that file. Already repaired on main by #936 (8f321e0); the test passes on main
  with the shared planner. No change here.
- **Host build and tests** (`launch-readings-native.fixture.ts`, "App launch on Desktop with the real host writes its
  readings for every step"): #874 (8922bd0) made the App launch test's Stop while launching step fail whenever the
  launch was refused for a reason other than Stop, and recognised Stop only by "was stopped", the Browser preview's
  words. On Desktop the panel refuses a launch that Stop ended with "Native launch was cancelled" (`host-runner.ts`),
  so every Desktop run of the step failed as "the launch never opened". The Jan 1 nightly (run 53111785930, before
  #874) read the same refusal in the same step and passed. The bisect's "not reproduced" does not hold: the fixture is
  skipped without `XRB_TEST_NATIVE_WORKSPACE`, the built host. Fix: `tools/pc-checks/launch-steps.mjs` knows both platforms' Stop words;
  any other refusal still fails the step. This also repairs Debug Tests > App launch on Desktop, which runs the same
  step. #905 (open) renames every platform's Stop refusal to "The launch was stopped", which the same rule accepts.
- **Control-panel tests 2/6** (`recordings-viewer-browser.test.ts`, "a Hands take whose frames are over the production
  batch limit arrives in bounded parts while the viewer answers presses"): a More actions press took over a second by
  the test's clock. The test came with #894 (80f1c54). The panel under test runs in the test's own process and, during
  the presses, reads the 18000-frame take cold; in the failed run its still read of that take took 12.7 s (0.7 s on a
  desktop), and the failing press came while the page was only waiting for the transfer's first answer (the server
  trace shows that request still open when the failure was captured), so the page had no part to decode. The second
  was spent in the test's process and its browser connection, not in the viewer. Fix: each press is timed in the page,
  from the click to the display frame that first shows the menu, against the same one-second budget; the test's clock
  and its process's longest event-loop delay are logged beside it.

## Validation

Before the fix each failing check failed with the nightly's own error; after it each passes on hosted CI.

- **Host build and tests**: the new `launch-steps.test.mjs` case ("Stop while launching passes when the panel refuses
  the launch Stop ended, on Browser and on Desktop") failed on the unfixed rule with "Stop while launching: the launch
  never opened (Native launch was cancelled)" and passes with the fix (9 of 9 in the file). The native lane of
  `ci-lanes.yml` at the fix (run 53250380211) built the host and passed every real-host step; in App launch steps with
  the real host, Stop while launching on desktop read the refusal "Native launch was cancelled", the run state stayed
  idle for 20 s after Stop, and the fixture passed 1 of 1 with all six parts.
- **Control-panel tests 2/6**: the files lane ran `recordings-viewer-browser.test.ts` for 10 rounds at the fix (run
  53250808826): 10 of 10 rounds passed 7 of 7. Across 31 or 32 presses a round, the longest press took at most 16 ms
  in the page and at most 187 ms by the test's clock; the test process's longest event-loop delay was at most 29 ms.
- **Control-panel tests 3/6** and **Node tests**: one files-lane round at the branch head (run 53250987678) passed
  `debug-test-message.test.ts`, `ci-policy.test.mjs` with the shared planner and `launch-steps.test.mjs`, 59 of 59.

## Evidence

Nightly `CI` on the default branch failed at a74baf4: https://github.com/timurproko/xrbuild/actions/runs/53242452629

### Host build and tests

Failed step: App launch steps with the real host

Failing tests:
- App launch on Desktop with the real host writes its readings for every step

```text
    0.111 [channel] listening on 127.0.0.1:55959
    0.112 [hands] off
    0.222 [channel] page connected (1 client)
    0.223 [channel] page connected (1 client)
    0.332 [host] page texture 928x649, DXGI format 87
    0.334 [host] first page frame (software)
    0.372 [host] window icon page favicon
    5.130 [host] page painted 0.4 fps, tracking 0 fps
   11.977 [channel] page disconnected
   11.977 [channel] page disconnected
   12.050 [host] shutting down after 642 frames
   12.242 [host] exit 0
[04:33:50] The check stopped: App launch on desktop failed: Stop while launching: the launch never opened (Native launch was cancelled).
Local file saved up to the stop:
  D:\a\_temp\launch-readings-native\r-fdshoq\launch-readings-report\pc-check-launch-2027-01-02-043243.txt
✖ App launch on Desktop with the real host writes its readings for every step (67419.9163ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 68558.3021
✖ failing tests:
test at packages\control-panel\test\launch-readings-native.fixture.ts:17:1
✖ App launch on Desktop with the real host writes its readings for every step (67419.9163ms)
  Error: App launch on desktop failed: Stop while launching: the launch never opened (Native launch was cancelled).
      at launchCheck (file:///D:/a/xrbuild/xrbuild/tools/pc-checks/launch-steps.mjs:172:44)
      at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
      at async capture (file:///D:/a/xrbuild/xrbuild/tools/pc-checks/engine.mjs:1926:15)
      at async captureCheck (file:///D:/a/xrbuild/xrbuild/tools/pc-checks/engine.mjs:1932:9)
      at async TestContext.<anonymous> (file:///D:/a/xrbuild/xrbuild/packages/control-panel/test/launch-readings-native.fixture.ts:26:13)
      at async Test.run (node:internal/test_runner/test:1439:7)
      at async startSubtestAfterBootstrap (node:internal/test_runner/harness:358:3) {
    faults: [ { part: 'stop-launching', text: 'Stop while launching: the launch never opened (Native launch was cancelled).' } ],
    logged: true,
    files: [ 'D:\\a\\_temp\\launch-readings-native\\r-fdshoq\\launch-readings-report\\pc-check-launch-2027-01-02-043243.txt' ]
  }
##[error]Process completed with exit code 1.
```

### Control-panel tests 2/6

Failed step: Run the group's control-panel test files

Failing tests:
- a Hands take whose frames are over the production batch limit arrives in bounded parts while the viewer answers presses, and is then painted in the canvas the still was drawn in

```text
✖ a Hands take whose frames are over the production batch limit arrives in bounded parts while the viewer answers presses, and is then painted in the canvas the still was drawn in (36018.9636ms)
✖ failing tests:
...
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  XRB_TEST_DEV_LAUNCHER: D:\a\xrbuild\xrbuild/.artifacts/dev-launcher/Release/xrb-dev-launcher.exe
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
Uploaded bytes 293546
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 484eab25724f1cbba0d6467f76b0350f2f908a82c62cd2b9136d8522b0467aa5
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-2 successfully finalized. Artifact ID 18443159629
Artifact ci-footprints-part-control-panel-2 has been successfully uploaded! Final size is 293546 bytes. Artifact ID is 18443159629
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/53242452629/artifacts/18443159629
##[end-action id=__timurproko_MyWorkflows_2.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=911]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows_2.__run]
##[group]Run exit 1
exit 1
shell: C:\Program Files\Git\bin\bash.EXE --noprofile --norc -e -o pipefail {0}
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  XRB_TEST_DEV_LAUNCHER: D:\a\xrbuild\xrbuild/.artifacts/dev-launcher/Release/xrb-dev-launcher.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
##[error]Process completed with exit code 1.
```

### Control-panel tests 3/6

Failed step: Run the group's control-panel test files

Failing tests:
- every Debug test question reaches the dialog in short words of its own, never a generic line

```text
✖ every Debug test question reaches the dialog in short words of its own, never a generic line (8.7421ms)
✖ failing tests:
...
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  XRB_TEST_DEV_LAUNCHER: D:\a\xrbuild\xrbuild/.artifacts/dev-launcher/Release/xrb-dev-launcher.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
With the provided path, there will be 1 file uploaded
Artifact name is valid!
Root directory input is valid!
Uploading artifact: ci-footprints-part-control-panel-3.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 275530
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 5e0a42f9e77a3928ec5a89996d41dda61ea3aeb45745561deb956ae5722b52cb
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-3 successfully finalized. Artifact ID 18444400194
Artifact ci-footprints-part-control-panel-3 has been successfully uploaded! Final size is 275530 bytes. Artifact ID is 18444400194
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/53242452629/artifacts/18444400194
##[end-action id=__timurproko_MyWorkflows_2.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1255]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows_2.__run]
##[group]Run exit 1
exit 1
shell: C:\Program Files\Git\bin\bash.EXE --noprofile --norc -e -o pipefail {0}
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  XRB_TEST_DEV_LAUNCHER: D:\a\xrbuild\xrbuild/.artifacts/dev-launcher/Release/xrb-dev-launcher.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_TEST_FILE_LIMIT_MS: 480000
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
##[error]Process completed with exit code 1.
```

### Node tests

Failed step: Run timurproko/MyWorkflows/actions/ci-record@main

```text
packages/runtime test: ✖ failing tests:
tools/pr-automation test: ✖ the shared planner keeps checks and chooses only suites whose tests are reached (46.788ms)
tools/pr-automation test: ✖ failing tests:
...
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact;outcome=success;conclusion=success;duration_ms=156]
##[start-action display=Run actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9;id=__timurproko_MyWorkflows.__actions_upload-artifact_2]
##[group]Run actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
with:
  name: ci-footprints-part-node-packages
  path: D:\a\_temp/ci-record-node-packages/ci-footprints.json
  retention-days: 2
  if-no-files-found: ignore
  compression-level: 6
  overwrite: false
  include-hidden-files: false
  archive: true
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_WORKFLOW_HOME: D:\a\xrbuild\xrbuild/.artifacts/workflow
##[endgroup]
With the provided path, there will be 1 file uploaded
Artifact name is valid!
Root directory input is valid!
Uploading artifact: ci-footprints-part-node-packages.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 44594
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 98881f8af6a0a3ba1f121518a7dfe5b78190c7744cc688a2b0d21db908febd0b
Finalizing artifact upload
Artifact ci-footprints-part-node-packages successfully finalized. Artifact ID 18442858319
Artifact ci-footprints-part-node-packages has been successfully uploaded! Final size is 44594 bytes. Artifact ID is 18442858319
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/53242452629/artifacts/18442858319
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1310]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows.__run]
##[group]Run exit 1
exit 1
shell: C:\Program Files\Git\bin\bash.EXE --noprofile --norc -e -o pipefail {0}
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_WORKFLOW_HOME: D:\a\xrbuild\xrbuild/.artifacts/workflow
##[endgroup]
##[error]Process completed with exit code 1.
```

### Merges since the last green night (93c0ab1)

- a74baf4d feat(debug-tests): bound the Tracker tuning and Turn wait replays
- 1c790837 feat(voice-assistant): add the voice pill and use it in the test app
- 5b9ea6d3 feat(ci): declare the paths folder-reading tests read for first runs
- 74d12e90 fix(debug-tests): judge live pointer and input answers from their readings
- 8182c4d5 fix(voice-assistant): finish the label leftovers, Wi-Fi spelling and the update test
- a5db7d67 fix(panel): write every label with a capital and draw every opener with one chevron
- 2901ce3a fix(ci): run each file in the files lane the way its own job does
- 8e1693a2 feat(debug-tests): split the seven Debug Tests over five minutes
- 4e6fb650 fix(debug-tests): make the Debug Tests suites pass again on main
- 9bcab418 fix(panel): keep changed extension controls during update
- 4b789d09 test(panel): repair three control-panel test files failing on main
- d755e014 feat(debug-tests): give every test window one layout with one status line
- 708fd247 feat(voice): group Voice Assistant's settings in four small tabs under App
- 18078ac6 fix(voice): take the managed run scope from the public runtime entry
- ee3c169c fix(voice): continue dropped model downloads and keep the reason in the Models row
- e415dbc8 feat(voice): download models once and package selected assets
- fd773e3b fix(recordings): tell files apart by their exact 64-bit ID before removing or replacing one
- a4c00825 feat(debug-tests): build and install test apps under Prerequisites, before Play
- ee983f3a test(panel): check the Apps list dot through the shared run status helper
- 11dca46b test(panel): answer no remote question unless a test is about Update
- 08f08b3f fix(fetch-deps): leave a payload a program still holds after a few seconds
- 97c60ef8 perf(recordings): start cold hand replay sooner by skipping the exact size walk when a ceiling fits
- de504b45 ci(xrbuild): give the record-step test groups a time budget under their job limits
- 4150ddc9 fix(debug-tests): Debug Tests photo and header tests pass again, and stopping a test no longer freezes the page
- 6a0443f2 fix(panel): even the inset under a notice that ends a narrow card, and settle three tests that fail by computer or load
- 30383e8f fix(panel): answer a press held when XR Build restarts fully instead of dropping it
- 1085540e fix(panel): polish the Apps page, its header menus and the photo viewer's header
- 6641088f fix(panel): leave a folder a program still holds after a few seconds
- 5ca783fd feat(headset): take headset photos at 2160 in MR and 2x eyes with 4x anti-aliasing in VR
- 80f1c549 perf(recordings): start hand replay sooner and send huge takes in bounded parts

### Bisect

- `ci-policy.test.mjs`: fails at the last green night too (the command may not work in this environment)
- `packages/control-panel/test/debug-test-message.test.ts`: fails at the last green night too (the command may not work in this environment)
- `packages/control-panel/test/launch-readings-native.fixture.ts`: not reproduced at the failing commit (flaky or already fixed)
- `packages/control-panel/test/recordings-viewer-browser.test.ts`: not reproduced at the failing commit (flaky or already fixed)
