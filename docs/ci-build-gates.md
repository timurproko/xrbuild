# Public build gates

The **Public build targets and leak gates** Windows CI job runs on every pull request (including drafts and docs-only changes), main push, schedule and manual dispatch. A failed, cancelled or unexpectedly skipped job blocks the ready-PR `CI required` aggregate. Body and label edits do not trigger CI.

## Coverage

- The canonical `templates/app` with an ordinary vendored neutral runtime, and the embedded Hello Cube app in a fresh public workspace snapshot.
- Actual Vite builds, Desktop ZIPs through `buildDelivery`, and Source ZIPs through `exportSource`. Both producers must pass completeness and leak verification before their real archive targets run. The Launcher also builds from the frozen snapshot and ships its AO chunk with both byte-checked upstream notices in its Desktop ZIP.
- Version 2 declared fixture plugin payloads: provider DLL, non-system helper DLL and model asset. The dependency import must resolve; an unselected file must not enter either ZIP.
- Both source ZIPs are extracted into separate folders, installed frozen with dependency hooks disabled, and rebuilt. Desktop app script bytes must match their authored build output.
- Every produced Desktop and Source ZIP is extracted and each file is scanned again with the package leak gate's build-tool name rule, after the target has written the archive. A file that names the build tool fails the job and is listed in the assertion.
- Twelve negative cases cover both gate profiles: planted UTF-16 binary markers, the short name alone as a library export and as a JSON key, absolute author paths, files injected after declaration capture, missing declared payloads, and unresolved non-system DLL imports. Each asserts the precise finding (or resolve diagnostic) and preserves an existing output sentinel. Expected refusals pass; a gate that accepts a planted fault fails the job.
- The reviewed prerequisite producer pin. Its first test step runs `prerequisite-producer.test.ts`, which compares the fingerprint of the native host, provider-session, plugin SDK, mesh supervisor and shared CMake sources, the native dependency lock and the host build recipe with `REVIEWED_PREREQUISITE_PRODUCER` in `packages/control-panel/src/prerequisite-producer.ts`. Node tests skip pull requests that change only native host sources, so this step is what fails such a pull request when it changes those inputs without moving the pin and adding its review record. The control-panel shards run the same test when they are selected. The job also runs `user-prerequisite.test.ts` ungated, because it is the contract check for `docs/user-prerequisites.md`; the shards run it again when selected. Outside the shard jobs, only these two guards and the nightly native lane name control-panel test files.
=======
- Ten negative cases cover both gate profiles: planted UTF-16 binary markers, absolute author paths, files injected after declaration capture, missing declared payloads, and unresolved non-system DLL imports. Each asserts the precise finding (or resolve diagnostic) and preserves an existing output sentinel. Expected refusals pass; a gate that accepts a planted fault fails the job.
- The reviewed prerequisite producer pin. Its first test step runs `prerequisite-producer.test.ts`, which compares the fingerprint of the native host, provider-session, plugin SDK, mesh supervisor and shared CMake sources, the native dependency lock and the host build recipe with `REVIEWED_PREREQUISITE_PRODUCER` in `packages/control-panel/src/prerequisite-producer.ts`. Node tests skip pull requests that change only native host sources, so this step is what fails such a pull request when it changes those inputs without moving the pin and adding its review record. The control-panel groups run the same test when they are selected. The job also runs `user-prerequisite.test.ts` ungated, because it is the contract check for `docs/user-prerequisites.md`; the groups run it again when selected. Outside the control-panel groups, only these two guards and the nightly native lane name control-panel test files.
>>>>>>> fcaef488 (chore(ci): fix the runner context in job env and the planner config)

The job's public-build fixture needs an installed Chrome or Edge, even on draft PRs. It opens generated and upgraded apps in the Vite dev server to verify font imports. The job also runs the user-prerequisite contract. Every other browser check, including the WebGL readback checks for mono and side-by-side anti-aliasing, transmission glass and per-eye ambient occlusion, the shared sidebars, live Hands preset status, Calibration recovery and the stable Runtime label and tab reveal, is a `packages/control-panel/test/*.test.ts` file. The shared planner (MyWorkflows `actions/ci-plan`, configured by `.delivery/ci.json`) decides which of those files each group runs: a pull request runs the files its change reaches, the failed files of its previous run and the smoke list; a draft runs none of them. Until the nightly footprint map exists, the planner runs every control-panel file in each group. Each group has a 30-minute limit.

In the package fixture, native files are small, non-executable PEs. That fixture needs no CEF download, private workspace, native toolchain, running app, server or device. It does **not** replace the nightly real compiled host/provider package acceptance test. Platform targets with user-provisioned tools remain outside this job.

The template has no authored lockfile. The fixture initializes one with hooks disabled (pinning Rollup to the reviewed embedded Vite graph), then all installations and relocated builds use frozen locks. Embedded dependencies use the committed public lock without re-resolution. Only writable copies are installed or built; product sources stay unchanged.

## Diagnostics and timing

The ambient-occlusion probe, which runs in the control-panel groups, reports the active browser phase on failure and measured per-eye shading and protected-draw counts on success in the test log. Its browser work has one completion deadline, separate from the DevTools command that starts it.

Each preparation and app/target case writes a JSON report with status, duration, pipeline logs, and any gate findings (staged path and reason). CI uploads only these reports on failure, retaining them for seven days, not author snapshots or payload ZIPs. CI has a twelve-minute job limit and an eight-minute fixture limit. The job runs in parallel with the existing test lanes; it performs no full host build. The complete focused run measured 55 seconds locally, including the negative cases and the sample's component/lifecycle tests. Budget approximately **2–3 additional Windows runner minutes** per CI run for this job including checkout, root installation and Corepack setup (estimate, not a hosted timing). It runs in parallel, so it adds no fixed 2–3 minutes to the existing ready-PR critical path. Reports record fixture durations so runner overhead can be distinguished from build time.

## Focused local run (Windows)

Install the root pinned dependencies and Corepack manager. Set `XRB_TEST_BROWSER` to the path to an installed Chrome or Edge executable and run (PowerShell example):

```powershell
$env:XRB_TEST_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
pnpm test:focus -- --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts
```

Without `XRB_TEST_BROWSER`, the local run still builds and packages the apps but skips browser launches and WebGL readback.

The runner gives the fixture one owned run below `DELIVERY_SCRATCH` (otherwise the documented fallback; see [development](development.md#test-and-native-check-scratch)) and removes it afterwards; `--keep` retains it. JSON diagnostics are retained outside the run, in ignored `.artifacts/public-build-reports/` (the folder CI uploads on failure), unless `XRB_BUILD_GATE_REPORTS` selects another folder; they survive the run's removal. The fixture uses compact names (`p-<6>/e/...`), a fixture-scoped package store and a 50-character pnpm virtual-store cap, and checks its real generated tree against the 196-character tail the runner budgets; CI runs it through the same runner below `runner.temp`. It removes its build snapshot on exit and starts no long-lived process. Run directly with `node --test`, it still falls back to ignored `.artifacts/build-gate/`.

## Holds, skips and manual lanes

- **OpenSpec hold.** A ready pull request that adds a directory under `openspec/changes/` (other than `archive`) is held: the planner skips every job, and `CI required` fails until the delivery bot archives the change and pushes its finalization commit; that commit starts the run.
- **Reruns.** A pull request whose previous completed run failed runs only that run's failed test files (from its `failed-tests-<job>-<group>` artifacts), the files its fix reaches and the smoke list. A job that failed without recorded files runs its full set.
- **Tree skip.** A push to `main` whose tree equals the tree of a merged pull request's green run is skipped by the planner; otherwise it runs what the merge reaches. Global inputs (`.delivery/ci.json`) select the full set.
- **Nightly.** The scheduled run plans every job, including the Host build and tests, and each control-panel group records its files' footprints; the merged map is the next planning input. A manual dispatch plans every job too, but records no footprints.
- **Manual lanes.** `ci-lanes.yml` runs only on dispatch: `lane` native runs the nightly host steps, `lane` files runs the `files` test paths back to back for `rounds` (1 to 10) in one job. It publishes no `CI required` check.
- **Mesh supervisor.** Each control-panel group restores the supervisor build from `actions/cache`, keyed on `native/mesh-supervisor/**` and `native/cmake/**`; a hit skips the configure and build.

The tree skip compares trees, not commits: a squash merge creates a new commit, but its tree equals the tested tree only when `main` did not move past the pull request's base.

## Nightly regression and triage

The scheduled run (01:17 UTC) is the full regression: every job runs, including **Host build and tests** and the control-panel groups. Each failed job names its failing tests with the node test runner's `✖ failing tests:` block, and each failing test job uploads its names as an artifact `failed-tests-<job>` with `failed-tests.json` (file, line, test name and job); a control-panel group uploads `failed-test-names-control-panel-<group>` instead, and the planner's rerun record is `failed-tests-<job>-<group>`, written by the shared record step. A job whose failure names no node test uploads one record naming the job.

The **Nightly triage** workflow runs after a failed scheduled run on main:

- A new failure opens one draft pull request `fix/nightly-<date>`, labelled `nightly-failure`, with an OpenSpec change scaffold. Its body holds the failing test files and names per failing job, the last 40 log lines of each failing job, links to the run and each job's log, and the merges on main since the last green nightly. It never merges, marks ready or arms auto-merge.
- A later failure while that pull request is open, and the next green night, are comments on it.
- A new failure also bisects up to five failing test files, one file at a time, between the last green nightly and the failing commit. This runs in one Windows job bounded to 40 minutes: each file must fail at the failing commit and pass at the green one, or it is reported inconclusive. The comment names the first failing merge for each file, or says why the bisect was inconclusive. A file that needs the native host build may report inconclusive because the bisect runner lacks that setup.

- The reviewed prerequisite producer pin. Its first test step runs `prerequisite-producer.test.ts`, which compares the fingerprint of the native host, provider-session, plugin SDK, mesh supervisor and shared CMake sources, the native dependency lock and the host build recipe with `REVIEWED_PREREQUISITE_PRODUCER` in `packages/control-panel/src/prerequisite-producer.ts`. Node tests skip pull requests that change only native host sources, so this step is what fails such a pull request when it changes those inputs without moving the pin and adding its review record. The control-panel groups run the same test when they are selected. The job also runs `user-prerequisite.test.ts` ungated, because it is the contract check for `docs/user-prerequisites.md`; the groups run it again when selected. Outside the control-panel groups, only these two guards and the nightly native lane name control-panel test files.

The job's public-build fixture needs an installed Chrome or Edge, even on draft PRs. It opens generated and upgraded apps in the Vite dev server to verify font imports. The job also runs the user-prerequisite contract. Every other browser check, including the WebGL readback checks for mono and side-by-side anti-aliasing, transmission glass and per-eye ambient occlusion, the shared sidebars, live Hands preset status, Calibration recovery and the stable Runtime label and tab reveal, is a `packages/control-panel/test/*.test.ts` file. The shared planner (MyWorkflows `actions/ci-plan`, configured by `.delivery/ci.json`) decides which of those files each group runs: a pull request runs the files its change reaches, the failed files of its previous run and the smoke list; a draft runs none of them. Until the nightly footprint map exists, the planner runs every control-panel file in each group. Each group has a 30-minute limit.

In the package fixture, native files are small, non-executable PEs. That fixture needs no CEF download, private workspace, native toolchain, running app, server or device. It does **not** replace the nightly real compiled host/provider package acceptance test. Platform targets with user-provisioned tools remain outside this job.

The template has no authored lockfile. The fixture initializes one with hooks disabled (pinning Rollup to the reviewed embedded Vite graph), then all installations and relocated builds use frozen locks. Embedded dependencies use the committed public lock without re-resolution. Only writable copies are installed or built; product sources stay unchanged.

## Diagnostics and timing

The ambient-occlusion probe, which runs in the control-panel groups, reports the active browser phase on failure and measured per-eye shading and protected-draw counts on success in the test log. Its browser work has one completion deadline, separate from the DevTools command that starts it.

Each preparation and app/target case writes a JSON report with status, duration, pipeline logs, and any gate findings (staged path and reason). CI uploads only these reports on failure, retaining them for seven days, not author snapshots or payload ZIPs. CI has a twelve-minute job limit and an eight-minute fixture limit. The job runs in parallel with the existing test lanes; it performs no full host build. The complete focused run measured 55 seconds locally, including the negative cases and the sample's component/lifecycle tests. Budget approximately **2–3 additional Windows runner minutes** per CI run for this job including checkout, root installation and Corepack setup (estimate, not a hosted timing). It runs in parallel, so it adds no fixed 2–3 minutes to the existing ready-PR critical path. Reports record fixture durations so runner overhead can be distinguished from build time.

## Focused local run (Windows)

Install the root pinned dependencies and Corepack manager. Set `XRB_TEST_BROWSER` to the path to an installed Chrome or Edge executable and run (PowerShell example):

```powershell
$env:XRB_TEST_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
pnpm test:focus -- --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts
```

Without `XRB_TEST_BROWSER`, the local run still builds and packages the apps but skips browser launches and WebGL readback.

The runner gives the fixture one owned run below `DELIVERY_SCRATCH` (otherwise the documented fallback; see [development](development.md#test-and-native-check-scratch)) and removes it afterwards; `--keep` retains it. JSON diagnostics are retained outside the run, in ignored `.artifacts/public-build-reports/` (the folder CI uploads on failure), unless `XRB_BUILD_GATE_REPORTS` selects another folder; they survive the run's removal. The fixture uses compact names (`p-<6>/e/...`), a fixture-scoped package store and a 50-character pnpm virtual-store cap, and checks its real generated tree against the 196-character tail the runner budgets; CI runs it through the same runner below `runner.temp`. It removes its build snapshot on exit and starts no long-lived process. Run directly with `node --test`, it still falls back to ignored `.artifacts/build-gate/`.

## Holds, skips and manual lanes

- **OpenSpec hold.** A ready pull request that adds a directory under `openspec/changes/` (other than `archive`) is held: the planner skips every job, and `CI required` fails until the delivery bot archives the change and pushes its finalization commit; that commit starts the run.
- **Reruns.** A pull request whose previous completed run failed runs only that run's failed test files (from its `failed-tests-<job>-<group>` artifacts), the files its fix reaches and the smoke list. A job that failed without recorded files runs its full set.
- **Tree skip.** A push to `main` whose tree equals the tree of a merged pull request's green run is skipped by the planner; otherwise it runs what the merge reaches. Global inputs (`.delivery/ci.json`) select the full set.
- **Nightly.** The scheduled run plans every job, including the Host build and tests, and each control-panel group records its files' footprints; the merged map is the next planning input. A manual dispatch plans every job too, but records no footprints.
- **Manual lanes.** `ci-lanes.yml` runs only on dispatch: `lane` native runs the nightly host steps, `lane` files runs the `files` test paths back to back for `rounds` (1 to 10) in one job. It publishes no `CI required` check.
- **Mesh supervisor.** Each control-panel group restores the supervisor build from `actions/cache`, keyed on `native/mesh-supervisor/**` and `native/cmake/**`; a hit skips the configure and build.

The tree skip compares trees, not commits: a squash merge creates a new commit, but its tree equals the tested tree only when `main` did not move past the pull request's base.

## Nightly regression and triage

The scheduled run (01:17 UTC) is the full regression: every job runs, including **Host build and tests** and the control-panel groups. Each failed job names its failing tests with the node test runner's `✖ failing tests:` block, and each failing test job uploads its names as an artifact `failed-tests-<job>` with `failed-tests.json` (file, line, test name and job); a control-panel group uploads `failed-test-names-control-panel-<group>` instead, and the planner's rerun record is `failed-tests-<job>-<group>`, written by the shared record step. A job whose failure names no node test uploads one record naming the job.

The **Nightly triage** workflow runs after a failed scheduled run on main:

- A new failure opens one draft pull request `fix/nightly-<date>`, labelled `nightly-failure`, with an OpenSpec change scaffold. Its body holds the failing test files and names per failing job, the last 40 log lines of each failing job, links to the run and each job's log, and the merges on main since the last green nightly. It never merges, marks ready or arms auto-merge.
- A later failure while that pull request is open, and the next green night, are comments on it.
- A new failure also bisects up to five failing test files, one file at a time, between the last green nightly and the failing commit. This runs in one Windows job bounded to 40 minutes: each file must fail at the failing commit and pass at the green one, or it is reported inconclusive. The comment names the first failing merge for each file, or says why the bisect was inconclusive. A file that needs the native host build may report inconclusive because the bisect runner lacks that setup.

Run the triage by hand with a run id: dispatch **Nightly triage** from Actions with `run_id` set. Only a scheduled run on main triages automatically.
