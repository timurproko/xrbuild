# Tasks

## 1. Responsive contained launch and cancellation fence

- [x] 1.1 Reserve a launch generation and enter Preparing after verified eligibility; move blocking create/bootstrap work outside the state mutex with launch-local handle ownership, contained suspended creation and a checked publication/resume fence; verify no blocking calls remain in the state-lock region.
- [x] 1.2 Retire Stop/expiry promptly and terminate/drain cancelled late work before releasing ownership; add test-only host barriers before create and before publication, proving prompt connect/heartbeat/status and retirement, zero cancelled-generation resumes and empty owned trees.
- [x] 1.3 Add a test-only supervisor worker-create/resume barrier and injected-clock boundary tests; verify no Ready without identity ACK, preparation expiry with heartbeats, no late revival and no descendant leaks.
- [x] 1.4 Preserve long verification, exact inventory, legacy state negotiation and prerequisite gate compatibility; verify existing focused negatives and document responsive launch/Stop semantics in docs/hand-mesh-plugins.md without changing main.cpp or host CMake unless essential.

## 2. Attributed deadlines and failure measurements

- [ ] 2.1 Make timeout decisions and generation retirement atomic with explicit verification/preparation/initial-consumer/active-consumer/frame causes; verify each cause independently with an injected clock and fresh valid heartbeats where applicable.
- [ ] 2.2 Expose live elapsed phase durations and freeze failure phase, cause, verification/preparation and consumer elapsed/admission fields on first failure; verify pre-Ready failures retain spent preparation time and repeated reads/Stop cannot inflate the snapshot.
- [ ] 2.3 Preserve completed verification timing and Ready acknowledgement timing; assert exact fake-clock values across long verification followed by stalled launch and document diagnostic field meanings and simultaneous-expiry priority.

## 3. Finite cold smoke independent of deadline policy

- [ ] 3.1 Derive realistic finite smoke manifests without changing the common one-second policy manifest; replace readiness sleep loops with a finite monotonic wait, consumer heartbeats and early terminal-failure exit, verified on ordinary, delayed and defaulted startup paths.
- [ ] 3.2 Make endless-progress deadline coverage clock-driven after observed progress; verify progress never renews the one-second allowance regardless of cold process speed.
- [ ] 3.3 Record launch/Ready elapsed times using fresh copied executables and isolated run directories with no prewarm; verify at least three bounded standalone/native host test runs from fresh build output and document measured smoke margin and finite outer process deadline.

## 4. Real SDK delayed-native-launch compatibility

- [ ] 4.1 Add a fixture-controlled native launch mode and focused driver using the real HandMeshClient; verify the unchanged two-second connect succeeds during a longer launch stall, heartbeat/state remain non-ready, and Ready plus geometry arrive after release without reconnect or reload.
- [ ] 4.2 Retain a genuinely unresponsive gateway negative and authentication/epoch/readiness regressions; verify production SDK timers and test-free supervisor behavior remain unchanged, and close every fixture/browser/server on success and failure.
- [ ] 4.3 Integrate focused SDK/native checks with the existing package fixture and finite subprocess bound; verify targeted local package checks, record the exact shared files changed against concurrent first-run work, and dispatch CI on the pushed implementation head for full control-panel, desktop-package and native coverage without waiting for results or running the full local suite.

## Workflow follow-up

- This commit is planning only. Stop for explicit plan approval before editing implementation or running native implementation tests.
- Keep the pull request draft; do not mark ready or merge. Report published head and pending CI honestly, including any unrelated failure that skips later native steps.
