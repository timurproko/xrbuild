# Design

## Context

Opened by nightly triage from the completed run. The workflow reran nothing and did not edit the default branch.

## Decisions

Two jobs failed. One failure is already fixed on the default branch; the other is fixed here.

- **Control-panel tests 5/6 is fixed on the default branch.** `controller-mapping-browser.test.ts` read no binding menus
  (`+ []`) in its running-lock check because a Headset card redraw could dispose the editor it had just mounted. The
  default branch fixed that test in `ef826f897` (test(panel): wait for the locked Controllers maps to render, #576), which
  leaves the Headset card first and waits for both hand maps. The test passed in that pull request's CI and in ten
  isolated Chrome rounds there, so this change leaves it alone.
- **Node tests: the only failing test is the stability bench's default CLI run.** `packages/sdk` failed
  `default CLI writes both fixtures, readable variant columns and parseable matching JSON`: `spawnSync` stopped the CLI at
  its 60 s limit (`status` null after 60088 ms). The `packages/runtime` block named only
  `provider recording rig-2026-10-08.hands: causal clean-still group distances`, a known-gap todo; that suite reported
  `fail 0` and passed.
- **The cause is CPU time, not a change to the bench.** The bench code has not changed since 2026-12-10, and locally the
  default run took the same time at the last green night (`82afd61`, 28.9 s) and at the failing commit (30.6 s). On the nightly
  runs from 2026-12-20 to 2026-12-25 the same test took 22 to 46 s on CI, and over 60 s on 2026-12-26, a night on which
  every suite in the job was slower (`packages/runtime` took 140 s against 41 to 95 s on those nights). New CPU-heavy Smoothing and Constraints tests in
  `packages/sdk` and `tools/pc-checks` run beside it, so a run that needs half a minute of CPU on its own no longer fits
  its limit on a loaded runner.
- **The fix removes work the bench repeated, and its output stays byte for byte the same.** The 60 s limit and every
  assertion stay. Three repeated costs go:
  - `replayVariant` and `injectFault` copied every frame with `structuredClone`, a third of the run's time. They now use
    `clonePlain`, which copies plain objects and arrays directly, keeps shared parts shared as `structuredClone` does,
    and hands anything else to `structuredClone`.
  - The built-in `provider raw` and `SDK defaults` columns replayed the same frames again although the bench already
    holds those replays as its reference and SDK comparison; they now reuse them.
  - `matchedAngles` and `stabilizerMetrics` computed the whole `skeletonMetrics` to read only its angle jumps or bone
    tracks. `skeletonMetrics` is split into `boneTrackMetrics` and `angleJumpMetrics`, and those callers compute only the
    part they read.
- **A new test guards the reuse.** It benchmarks the touch recording with the built-in variants and copies of them, which
  the bench replays on their own, and requires equal clean metrics and fault scenarios for each pair.

## Validation

- The default CLI run used 37.0 s of CPU before this change and 15.4 s after it. Its JSON report and table are byte for
  byte the same; so are the touch recording's reports with the refiner, bone stabilizer, joint gate and correction
  variant modules.
- `stability-bench.test.ts` passed 10 rounds in a row with no retries, all 8 tests each round. The default CLI test took
  11.5 to 15.7 s, against 28.9 to 30.6 s for the same run before this change on the same computer.
- The new reuse test failed when the SDK column took the next scenario's fault replay, and when the raw column reused its
  clean replay for a fault scenario.
- Control-panel tests 5/6 has no change here: `ef826f897` on the default branch fixed it, and its pull request's CI
  passed the Controllers test.

## Evidence

Nightly CI on the default branch failed at 9f42312: https://github.com/timurproko/xrbuild/actions/runs/51914212618

### Node tests

Failed step: Run timurproko/MyWorkflows/actions/ci-record@main

```text
packages/runtime test: ✖ failing tests:
packages/sdk test: ✖ default CLI writes both fixtures, readable variant columns and parseable matching JSON (60088.7556ms)
packages/sdk test: ✖ failing tests:
...
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact;outcome=success;conclusion=success;duration_ms=215]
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
Uploaded bytes 29081
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 9f8f88196dcc4d949ec85b012de543ec35aa1243eedd447aa082c587706f59ff
Finalizing artifact upload
Artifact ci-footprints-part-node-packages successfully finalized. Artifact ID 17898839555
Artifact ci-footprints-part-node-packages has been successfully uploaded! Final size is 29081 bytes. Artifact ID is 17898839555
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/51914212618/artifacts/17898839555
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=847]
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

### Control-panel tests 5/6

Failed step: Run the group's control-panel test files

Failing tests:
- App > Controllers: headset apps only; bindings are Headset Run values that the block's one Run presets menu saves, applies and resets

```text
✖ App > Controllers: headset apps only; bindings are Headset Run values that the block's one Run presets menu saves, applies and resets (8492.5875ms)
✖ failing tests:
...
  compression-level: 6
  overwrite: false
  include-hidden-files: false
  archive: true
env:
  XRB_FAILED_TESTS_FILE: D:\a\xrbuild\xrbuild/.artifacts/failed-tests.ndjson
  XRB_TEST_BROWSER: C:/Program Files/Google/Chrome/Application/chrome.exe
  XRB_TEST_MESH_SUPERVISOR: D:\a\xrbuild\xrbuild/.artifacts/mesh-supervisor/Release/xrb-mesh-supervisor.exe
  PNPM_HOME: C:\Users\runneradmin\setup-pnpm\node_modules\.bin
  XRB_TEST_BROWSER_FAILURE_DIR: D:\a\_temp/control-panel-browser-failures
  XRB_TEST_ROOT: D:\a\_temp/control-panel
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
With the provided path, there will be 1 file uploaded
Artifact name is valid!
Root directory input is valid!
Uploading artifact: ci-footprints-part-control-panel-5.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 141872
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 64d3a6f9222b96ffda1661d0cf663aa6431bbe6a220cfcbb2a7547917dbcfcac
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-5 successfully finalized. Artifact ID 17899436677
Artifact ci-footprints-part-control-panel-5 has been successfully uploaded! Final size is 141872 bytes. Artifact ID is 17899436677
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/51914212618/artifacts/17899436677
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1046]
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
  XRB_PROOF_DIR: D:\a\_temp/panel-ui-proof
##[endgroup]
##[error]Process completed with exit code 1.
```

### Merges since the last green night (82afd61)

- 9f423128 refactor(panel): draw toasts, menus and setup views with React components
- 9e9f1f99 test(panel): fail the Controllers lock check when the editor draws no menus
- b7092787 feat(panel): render the Design library from the app's own components in three sections
- 1b2b9ce9 fix(panel): fix the causes of three control-panel tests that failed at random on CI
- 36fefd7b fix(panel): colour the controller drawing's inputs again after the ds- rename
- 033b3f5a test(panel): wait for the console's history read before the Hands test's last check
- 7e78124d fix(panel): show job lines, stages and ends sent before a page's event stream connects
- 2c3ef052 feat(headset): show why no Quest is found and install its adb from the Run tab
- aea914c1 fix(panel): keep the AI tab drawn and move it into the App card
- ea6d470a feat(agents): ship XR Build's Cloudflare OAuth client id
- 8b753bed refactor(panel): rename design-system xrb- class names to ds-
- 28ce8edb fix(panel): judge an app build by its inputs, not the saved time of app.json
- 28f72e6f fix(test): wait for the Apps page's event stream before the package dialog's first line
- 61a7c4bf fix(panel): keep dialog action labels on one line
- 2a12b070 refactor(panel): draw the panel's raw-markup patterns with design-system components
- aaecf94d feat(agents): add an AI relay so packaged apps use AI without a key
- 879527a3 feat(panel): draw the other sections ahead when the product menu opens
- 97b8bc09 perf(hands): keep a two-hand Smoothing capture under the 2 ms allowance
- b1554cc5 feat(agents): add the Agents plugin with key storage and an AI call for apps
- c10be551 feat(pc-checks): add shake check for hand jitter by speed
- e1ac84b7 feat(panel): rebuild the Design page as a component library
- 8aa6079b feat(hands): rebuild Smoothing as a corrective skeleton filter
- 538e2e2d feat(headset): run apps on a Quest by cable or Wi-Fi with live Dev server
- 6ce0ac94 fix(panel): show Launcher and UI Kit as published in the Publish tab
- 130fade0 fix(hands): accept tracker scores a little over 1 in acquisition and recording checks
- c2ae554d refactor(panel): list Rebuild all last in the More menu
- 97683132 fix(panel): refuse a long-held section folder rename with the reason
- b96d79e5 fix(runtime): keep a correction layer on when a tracker score is a little over 1
- e770fcbf fix(test): wait for a page's static shell before reading its ready expression
- 13b5dc92 fix(panel): open no dialog for a queued Update and drop it at shutdown

### Bisect

- `packages/control-panel/test/controller-mapping-browser.test.ts`: not reproduced at the failing commit (flaky or already fixed)
- `test/stability-bench.test.ts`: fails at the last green night too (the command may not work in this environment)
