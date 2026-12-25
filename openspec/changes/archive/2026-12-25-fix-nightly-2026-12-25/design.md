# Design

## Context

Opened by nightly triage from the completed run. The workflow reran nothing and did not edit the default branch.

## Decisions

Both failures are races that the bisect could not reproduce at the failing commit. Neither is fixed on the default branch:
it has since moved only the panel's UI files and this test's import paths.

- **Host build and tests: the provider worker now writes each event line whole.** The worker wrote an `@provider` event
  as several `std::cout` pieces, and the MSVC stream releases its lock between pieces. The transport thread's log line
  (`LOGI`, which prints to the same stdout) could land between them. The failing line was
  `@provider     0.000 [channel] page connected (1 client)`: the JSON error at position 10 is the `[` after the log's
  nine-character time field and a space. A real panel stops the session on such a line, so this is a product fix, not a
  test change. `native/provider-session/provider_events.h` now builds the line first and writes it with one `fwrite`,
  which holds the stream lock for the whole line.
- **The provider frame tests race the log against events.** `provider-frame-tests` starts a logging thread and the event
  writer together, then checks that 20000 events and 20000 log lines all arrive whole and in order. Against the old
  piecewise write it fails on the same broken line as the nightly.
- **Control-panel tests 5/6: the Controllers test waits for Reset's save.** Reset to defaults shows the defaults on the
  page at once and saves them when the page's `clear` write answers, as choosing a preset already does. The test read the
  saved values as soon as the page showed the defaults, so it sometimes read them before the save. It now waits for the
  page's `clear` write to answer, then reads them. No assertion, budget or timeout changed.
- **The reviewed prerequisite producer pin moves with the provider worker.** The producer fingerprint covers the
  provider-session sources, so `REVIEWED_PREREQUISITE_PRODUCER` takes the new fingerprint with its review record.
  `host-artifacts.ts` lists `provider_events.h` among those sources, so the fingerprint, the host build key and Rebuild
  freshness cover the new header. Restoring the four inputs reproduces the previous pin.

## Validation

- `provider-frame-tests` passed three rounds in a row on the fix. With the event written in `std::cout` pieces again it
  failed three rounds out of three, on `@provider     0.000 [channel] page connected (1 client)`.
- `hand-worker-transport.test.ts` passed 10 rounds in a row against the rebuilt worker and supervisor. Each round included
  `supervisor forces and joins a worker that never reads Stop`.
- The Controllers test before this change failed on the nightly's assertion when the page's `clear` write was delayed by
  1.5 seconds. The edited test passed under the same delay. With the panel answering `clear` without clearing, the edited
  test failed.
- The edited Controllers test passed 10 rounds in a row in Chrome.
- `prerequisite-producer.test.ts` passed with the new pin.

## Evidence

Nightly CI on the default branch failed at 6af0901: https://github.com/timurproko/xrbuild/actions/runs/51748922779

### Host build and tests

Failed step: Run node tools/test-runner/run.mjs -- packages/control-panel/test/hand-provider-worker.test.ts packages/control-panel/test/hand-session-selection.test.ts packages/control-panel/test/hand-worker-transport.test.ts packages/control-panel/test/hand-session.test.ts

Failing tests:
- supervisor forces and joins a worker that never reads Stop

```text
✔ recent malformed nanJoint rate fails with a safe visible diagnostic, while healthy frames reset it (1733.4416ms)
✔ existing explicitly selected synthetic source runs through the same headless ABI lifecycle (92.9501ms)
✔ session preparation snapshots selected owner/settings/profile without an app or source substitution (130.181ms)
✔ session routes require exact Host/Origin, fetch metadata, header and memory-only capability before acquisition (60.7104ms)
✔ Stop during preparation fences late Start and drains before another owner can acquire (73.9297ms)
✔ timed-out Stop releases exactly once when cancelled preparation later resolves and permits restart (50.1661ms)
✔ timed-out Stop releases exactly once when cancelled preparation later rejects and permits restart (46.0198ms)
✔ supervisor crash reaps the exact owned worker by creation identity and permits Start without stale Busy (330.6643ms)
✔ real reserved supervised session is owner-bound, receives native handoff, stops and releases on page loss (627.6599ms)
✔ supervised explicit Stop returns only after its worker has exited and the socket closes (199.078ms)
✔ native supervisor contains the worker at birth and launcher death leaves no live child or socket (63.209ms)
✔ actual panel-process death closes the supervisor job and its worker (97.9204ms)
✔ supervisor joins hung owned-provider teardown before releasing the isolated acquisition slot (465.758ms)
✔ read-only reaper distinguishes creation identity, never kills a reused PID, and joins the designated worker (204.5115ms)
✖ supervisor forces and joins a worker that never reads Stop (5100.6885ms)
✔ headless socket requires exact Origin and first-message capability and never leaks credentials in URL/logs (126.5239ms)
✔ filtered and intact observations share one consumption credit and newest pending slot (1272.9391ms)
✔ one in-flight frame plus newest pending survives a slow receiver, retains raw packets/epochs and answers clock mapping (425.8113ms)
ℹ tests 24
ℹ suites 0
ℹ pass 23
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8954.7558
✖ failing tests:
test at packages\control-panel\test\hand-worker-transport.test.ts:124:1
✖ supervisor forces and joins a worker that never reads Stop (5100.6885ms)
  SyntaxError [Error]: Unexpected non-whitespace character after JSON at position 10 (line 1 column 11)
      at JSON.parse (<anonymous>)
      at LineSplitter.onLine (file:///D:/a/xrbuild/xrbuild/packages/control-panel/test/hand-worker-transport.test.ts:18:121)
      at LineSplitter.push (file:///D:/a/xrbuild/xrbuild/packages/control-panel/src/jobs.ts:108:47)
      at Socket.<anonymous> (file:///D:/a/xrbuild/xrbuild/packages/control-panel/test/hand-worker-transport.test.ts:17:61)
      at Socket.emit (node:events:514:28)
      at addChunk (node:internal/streams/readable:575:12)
      at readableAddChunkPushByteMode (node:internal/streams/readable:526:3)
      at Readable.push (node:internal/streams/readable:406:5)
      at Pipe.onStreamRead (node:internal/stream_base_commons:194:23)
##[error]Process completed with exit code 1.
```

### Control-panel tests 5/6

Failed step: Run the group's control-panel test files

Failing tests:
- App > Controllers: headset apps only; bindings are Headset Run values that the block's one Run presets menu saves, applies and resets

```text
✖ App > Controllers: headset apps only; bindings are Headset Run values that the block's one Run presets menu saves, applies and resets (5019.5531ms)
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
Uploaded bytes 59443
Finished uploading artifact content to blob storage!
SHA256 digest of uploaded artifact is da23b58a87d4abf8c35763ec371e3473d2a2ace557ede9ae7ef43c4c694c3773
Finalizing artifact upload
Artifact ci-footprints-part-control-panel-5 successfully finalized. Artifact ID 17833489649
Artifact ci-footprints-part-control-panel-5 has been successfully uploaded! Final size is 59443 bytes. Artifact ID is 17833489649
Artifact download URL: https://github.com/timurproko/xrbuild/actions/runs/51748922779/artifacts/17833489649
##[end-action id=__timurproko_MyWorkflows.__actions_upload-artifact_2;outcome=success;conclusion=success;duration_ms=1534]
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

- 6af09010 refactor(panel): serve controller schemas read-only
- 9c3237b7 feat(panel): one Run preset menu for the whole Headset settings block
- f82f2be1 fix(panel): end the screen read's whole PowerShell tree at its time limit
- 1843749d fix(panel): capitalize status labels and share one subtle control hover
- 40c50449 test(panel): keep every Resource Timing entry on browser test pages
- 53322a30 test(panel): send tab-mode browser commands on to the page that replaced theirs
- ecaca10e fix(panel): keep the reconnecting notice until the panel answers after the loss
- 02eb2fb9 chore(ci): record browser-served modules and node and embedded footprints, and measure test durations
- bcd98219 fix(panel): ask for no Rebuild while a plugin change waits for running work to end
- e437cf4c test(panel): fix the Debug overlay and Joint axes browser test flakes
- d6e2752e feat(panel): console tabs beside More, maintenance on the right and tab checkboxes in More
- b0aa7dc4 fix(panel): stop the Publisher dropdown spinning once its save ends
- 334f81ed test(panel): edit the publication slug once the Publish form has settled
- e740d5ab feat(recorder): show takes on one line with hover rename and delete, playback in the drawer header
- 8f150734 perf(host): present fresh paints with Present(0, 0) in the next-refresh mode
- 38950d72 fix(panel): show the Apps page without its 3-second self-wait
- efb58688 fix(panel): show no Rebuild needed toast for a plugin reload the panel finishes by itself
- 7e1d3d25 chore(ci): run only the tests a change reaches
- 139d094e refactor(panel): draw the Hands page from the shared design system
- 39b8e716 docs(debug): name the FPS card in the hand readings section and fix its code comment
- 41296a99 feat(panel): fold plugin settings named in a top-level advancedSettings list
- 529276d2 test(panel): post the Hands console error once the console's live stream is open
- 5cea667f fix(control-panel): keep the build tool's short name out of the packaged setup view
- 1abce636 test(panel): give the component-settings fixture a fixed monitor list
- dd096e62 fix(control-panel): show a chosen publisher at once when a projects read waits to be drawn
- 385cf73c test(panel): wait for the pointer to re-arm before recorded-input CEF cases pinch again
- 9ddeccf4 fix: restore large-file package builds and the nightly host test
- 0583d51c docs(debug): list what the FPS card draws in the Debug guide
- 47b05293 fix(panel): read settings again after a change notice during the first read
- e89ef60d fix(panel): read refused Run settings again only when asked

### Bisect

- `packages/control-panel/test/controller-mapping-browser.test.ts`: not reproduced at the failing commit (flaky or already fixed)
- `packages/control-panel/test/hand-worker-transport.test.ts`: not reproduced at the failing commit (flaky or already fixed)
