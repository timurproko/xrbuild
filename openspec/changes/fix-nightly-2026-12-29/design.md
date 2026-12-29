# Design

## Context

Opened by nightly triage from the completed run. The workflow reran nothing and did not edit the default branch.

## Decisions

- To be written once the cause is known: what failed, why, and the smallest safe fix.

## Evidence

Nightly CI on the default branch failed at b338eb1: https://github.com/timurproko/xrbuild/actions/runs/52480350781

### Node tests

Failed step: Run timurproko/MyWorkflows/actions/ci-record@main

```text
packages/runtime test: ✖ failing tests:
tools/module-boundaries test: ✖ core source files over 800 lines are listed with a ceiling and stay within it (378.9445ms)
tools/module-boundaries test: ✖ failing tests:
...
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact;outcome=success;conclusion=success;duration_ms=178]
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
Uploaded bytes 34957
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 355c980a03e2bed4834f09dd6df842abac2ef561262c4fd7fccc296205a16bab
Finalizing artifact upload
Artifact ci-footprints-part-node-packages successfully finalized. Artifact ID 18127377969
Artifact ci-footprints-part-node-packages has been successfully uploaded! Final size is 34957 bytes. Artifact ID is 18127377969
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/52480350781/artifacts/18127377969
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=991]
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

### Control-panel tests 2/6

Failed step: Run the group's control-panel test files

Failing tests:
- Settings' MOUSE section: per app, only with Mouse; Cursor, its preview, then Dot for Ring

```text
✖ Settings' MOUSE section: per app, only with Mouse; Cursor, its preview, then Dot for Ring (20263.4419ms)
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
Uploaded bytes 141516
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 8dc65c8a2c1e0789286d57004a08226e4afd22c4886e46c34b9cad7c6e238f43
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-2 successfully finalized. Artifact ID 18127169987
Artifact ci-footprints-part-control-panel-2 has been successfully uploaded! Final size is 141516 bytes. Artifact ID is 18127169987
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/52480350781/artifacts/18127169987
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1240]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows.__run]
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

### Control-panel tests 6/6

Failed step: Run the group's control-panel test files

Failing tests:
- published host app uses Unpublish and locked destination across stale package-specific metadata

```text
✖ published host app uses Unpublish and locked destination across stale package-specific metadata (17496.1355ms)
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
Uploading artifact: ci-footprints-part-control-panel-6.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 174417
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 6f9e87c50278091f4aae5b3ba679803152f136297e73398cdcfa93a2f8b73e0e
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-6 successfully finalized. Artifact ID 18128457328
Artifact ci-footprints-part-control-panel-6 has been successfully uploaded! Final size is 174417 bytes. Artifact ID is 18128457328
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/52480350781/artifacts/18128457328
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1752]
##[start-action display=Run exit 1;id=__timurproko_MyWorkflows.__run]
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

### Merges since the last green night (82afd61)

- b338eb11 test(ci): synchronize prerequisite cleanup and Headset reload checks
- 7749acd6 test(panel): guard server layers and source file size
- 576b490d feat(panel): share one data folder between packaged apps and keep logs in the workspace
- 236d0117 feat(headset): make hands and controllers work together when both are ticked
- 2fbf8fb2 feat(headset): add a Pointer tab with a live preview and live controller options
- 59ee0ba8 feat(headset): add the VR or MR Mode setting to headset apps
- bfb35218 test(tools): judge the repository shortcut coordinator test by its start
- acdff83d fix(panel): audit prerequisite setup bundle after dropdown update
- e3bd39c1 test(panel): disable the Agents plugin in the recorded-input CEF recorder home
- 5c815615 feat(runtime): add FSR1 as an Upscaler type
- 1a6e9aac fix(panel): unmount the controller map after the Settings card's commit
- 8efc59e2 fix(panel): keep a dropdown open when an earlier scroll is reported after it opens
- 3a6c31de refactor(panel): convert the shared models to TypeScript
- 9878e378 test(panel): measure the Update error Copy button only at the page's own size
- 4bd630bd fix(mesh): retry published mesh connections after a late reply
- 3bed652c test(panel): allow Update in the no-rebuild browser test
- a70c4f49 feat(runtime): run app post-processing after Upscale at output resolution
- 07aa6190 fix(panel): keep focus on the App AI links and badge across redraws
- 5c1294a9 feat(headset): add the Render tab with Anti-aliasing, Render scale and Foveation
- 27bf7e6a fix(headset): serve controller models and face hit dots
- afce83d7 feat(headset): give headset apps the Hands tab with the Hands presets
- 7b1b14c4 fix(publish): wait out slow Pages builds instead of reverting them
- 920514a7 feat(panel): capture previews in any browser in Screenshots
- 21fef62d feat(panel): remove XR Build Dev from a Quest and tidy the runtime, status and empty copy
- 996af837 perf(ci): split the control-panel tests into 8 groups
- 30615313 feat(headset): open packaged apps in Meta's immersive WebXR tab
- 571b1fc3 feat(panel): add a Screenshots panel that captures Browser, Desktop, Station and Headset
- e33d440f fix(headset): start proxy and hmr apps with Dev server, keep Install usable, small follow-ups
- f8a0fb52 feat(panel): hide Hands where it cannot run, with four small panel tweaks
- 56efd752 fix(panel): stop the AI header showing Saving after a plugin card redraw

### Bisect

- `file-size.test.mjs`: fails at the last green night too (the command may not work in this environment)
- `packages/control-panel/test/app-cursor-browser.test.ts`: not reproduced at the failing commit (flaky or already fixed)
- `packages/control-panel/test/publication-ui-browser.test.ts`: not reproduced at the failing commit (flaky or already fixed)
