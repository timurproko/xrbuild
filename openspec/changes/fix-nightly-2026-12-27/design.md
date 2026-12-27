# Design

## Context

Opened by nightly triage from the completed run. The workflow reran nothing and did not edit the default branch.

## Decisions

- To be written once the cause is known: what failed, why, and the smallest safe fix.

## Evidence

Nightly CI on the default branch failed at 822d779: https://github.com/timurproko/xrbuild/actions/runs/52073361390

### Control-panel tests 3/6

Failed step: Run the group's control-panel test files

Failing tests:
- Design offers the shell menu and status bar, keeps maintenance explicit and simulates every action

```text
✖ Design offers the shell menu and status bar, keeps maintenance explicit and simulates every action (6073.5771ms)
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
Uploading artifact: ci-footprints-part-control-panel-3.zip
Beginning upload of artifact content to blob storage
Uploaded bytes 131275
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is 2879d235448ee970910d650e19e5a91c4cd3025aad1b022c24c204210193a762
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-3 successfully finalized. Artifact ID 17961413807
Artifact ci-footprints-part-control-panel-3 has been successfully uploaded! Final size is 131275 bytes. Artifact ID is 17961413807
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/52073361390/artifacts/17961413807
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1615]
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

- 822d7796 feat(panel): remove the Rebuild label, toasts and dialog for automatic work
- fdaa1348 feat(agents): several named keys per provider, chosen per app
- 184ea543 feat(panel): rebuild what changed in the background while the panel is idle
- f79b3a49 fix(agents): sync Cloudflare keys and simplify settings
- 2e8b8489 test(hands): cut the stability bench's repeated work so its default run fits its limit
- ade5db74 fix(ci): name and stop stalled control-panel test files
- 5aa76fb0 fix(panel): keep the app card whole while plugin services reload
- 05be1e18 fix(headset): open local runs in immersive XR
- a87979e3 fix(panel): keep the panel styled through an Update and stop running out of file handles
- ef826f89 test(panel): wait for the locked Controllers maps to render
- 1b22ed1a fix(panel): restore the Design library Agents key samples
- 91934d6a fix(agents): use the panel's settings fields on the Agents page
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

### Bisect

- `packages/control-panel/test/design-gallery-browser.test.ts`: not reproduced at the failing commit (flaky or already fixed)
