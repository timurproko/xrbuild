# Public build gates

The **Public build targets and leak gates** Windows CI job is planned on every pull request (including drafts and docs-only changes), main push, schedule and full manual dispatch. A planned job that fails, is cancelled or is skipped blocks the ready-PR `CI required` aggregate. Body and label edits do not trigger CI.

## Coverage

- The canonical `templates/app` with an ordinary vendored neutral runtime, and the embedded Hello Cube app in a fresh public workspace snapshot.
- Actual Vite builds, Desktop ZIPs through `buildDelivery`, and Source ZIPs through `exportSource`. Both producers must pass completeness and leak verification before their real archive targets run. The Launcher also builds from the frozen snapshot and ships its AO chunk with both byte-checked upstream notices in its Desktop ZIP.
- Version 2 declared fixture plugin payloads: provider DLL, non-system helper DLL and model asset. The dependency import must resolve; an unselected file must not enter either ZIP.
- The template and Hello Cube source ZIPs are each extracted into a separate folder, installed frozen with dependency hooks disabled, and rebuilt. Desktop app script bytes must match their authored build output. Both apps' archives, and the Launcher's Desktop ZIP, are extracted and scanned again for build-tool names after the target writes them.
- A fresh workspace copy of the bundled UI Kit passes the strict source stage used by Headset and Export ZIP. The fixture checks that the ZIP carries the original README as `README.app.md` and that the former SDK reference still fails the gate.
- Twelve negative cases cover both gate profiles: planted UTF-16 binary markers, the short name alone as a library export and as a JSON key, absolute author paths, files injected after declaration capture, missing declared payloads, and unresolved non-system DLL imports. Each asserts the precise finding (or resolve diagnostic) and preserves an existing output sentinel. Expected refusals pass; a gate that accepts a planted fault fails the job.
- The reviewed prerequisite producer pin. Its first test step runs `prerequisite-producer.test.ts`, which compares the fingerprint of the native host, provider-session, plugin SDK, mesh supervisor and shared CMake sources, the native dependency lock and the host build recipe with `REVIEWED_PREREQUISITE_PRODUCER` in `packages/control-panel/src/prerequisite-producer.ts`. Node tests skip pull requests that change only native host sources, so this step is what fails such a pull request when it changes those inputs without moving the pin and adding its review record. The control-panel job ignores this file, so its groups never run it. The job also runs `user-prerequisite.test.ts` ungated, because it is the contract check for `docs/user-prerequisites.md`; the control-panel job ignores that file too. Outside the control-panel job, only these two guards and the nightly native lane name control-panel test files.

The job's public-build fixture needs an installed Chrome or Edge, even on draft PRs. It opens generated and upgraded apps in the Vite dev server to verify font imports. The job also runs the user-prerequisite contract. Every other browser check, including the WebGL readback checks for mono and side-by-side anti-aliasing, transmission glass and per-eye ambient occlusion, the shared sidebars, live Hands preset status, Calibration recovery and the stable Runtime label and tab reveal, is a `packages/control-panel/test/*.test.ts` file. The shared planner (MyWorkflows `actions/ci-plan`, configured by `.delivery/ci.json`) decides which of those files each group runs: a pull request runs the files its change reaches, the failed files of its previous run and the smoke list; a draft runs none of them. Until a full run's footprint map exists (from the nightly or a manual dispatch), the planner splits every control-panel file across the groups, balanced by the committed duration map `.delivery/control-panel-durations.json` (measured seconds per file). Each group has a 30-minute limit.

In the package fixture, native files are small, non-executable PEs. That fixture needs no CEF download, private workspace, native toolchain, running app, server or device. It does **not** replace the nightly real compiled host/provider package acceptance test. Platform targets with user-provisioned tools remain outside this job.

The template has no authored lockfile. The fixture initializes one with hooks disabled (pinning Rollup to the reviewed embedded Vite graph), then all template installations and relocated builds use frozen locks. The bundled snapshot uses the committed public lock without re-resolution. The UI Kit workspace copy generates its own lock with hooks disabled and does not install dependencies. Only writable copies are installed or built; product sources stay unchanged.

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

## Duration map

Every control-panel group measures each test file's duration (`tools/pr-automation/file-durations-reporter.mjs`: the sum of the file's top-level tests, inside the test process) and uploads it as `control-panel-durations-<group>`. The committed map is the planner's input: refresh it from a run that ran every control-panel file (a full plan, such as the nightly or a change to a global input):

```powershell
gh run download <run id> --pattern "control-panel-durations-*" --dir .artifacts/durations
node tools/pr-automation/refresh-test-durations.mjs .artifacts/durations
```

A file missing from the map counts as the median, so new test files need no entry; refresh the map when group times drift apart.

## Holds, skips and manual lanes

- **OpenSpec hold.** A ready pull request that adds a directory under `openspec/changes/` (other than `archive`) is held: the planner skips every job, and `CI required` fails until the delivery bot archives the change and pushes its finalization commit; that commit starts the run.
- **Fix pushes.** A pull request whose previous completed run failed runs that run's failed test files (from its `failed-tests-<job>-<group>` artifacts), the files its fix reaches and the smoke list. A job that failed without recorded files runs its full set. A held run counts as no previous run: the planner passes over a hold or light run when it looks for the previous one, so the finalized head of an OpenSpec hold plans as a reached run, whether or not the finalization push cancelled the hold.
- **Retry without a push.** For a ready, same-repository pull request into `main`, use the latest failed first-attempt CI run on its current head: `gh workflow run ci.yml --ref main -f retry_run=<failed-run-id>`. The shared planner accepts failures only in the control-panel shards' recorded test step. Setup failures, missing reports, other failed jobs, conflicts and unverifiable merges are refused, not expanded into a full run. The retry runs only the reported files on the pinned merge with current `main`. When GitHub's test merge still points to an older ancestor of `main`, the shared retry checkout verifies and checks out the planned local merge instead. Normal CI and fresh GitHub test merges keep the ordinary checkout. The shared aggregate publishes `CI required` on the unchanged pull request head only after those tests pass and it revalidates the tested tree and its inputs. Delivery remains a separate check. Retry dispatches do not write default-branch caches or publish footprints.
- **Tree skip.** A push to `main` whose tree equals the tree of a merged pull request's green run is skipped by the planner; otherwise it runs what the merge reaches. Global inputs (`.delivery/ci.json`) select the full set.
- **Nightly and full dispatch.** The scheduled run and a dispatch with no `retry_run` both plan every job, including the Host build and tests, and each control-panel group records its files' footprints. The **Merge the full run's footprints** job merges the parts whenever the plan succeeded, even when a test group failed, because each group uploads its part either way; the planner reads the newest such map on `main`. Both also record the repository files each browser test's page was served (the panel server writes them while `XRB_SERVED_MODULES_FILE` is set, and `tools/pr-automation/served-modules.mjs` turns them into the recorder's `browser-modules` file), and the Node tests and Embedded public boundaries jobs record the footprints of their test files through `tools/pr-automation/footprint-command.mjs`, which maps the embedded tests' copied sources back to repository paths. The Host build and tests job is `nightly_only`: only the scheduled run and a manual dispatch plan it, never a pull request or a push to `main`, including a pull request that changes a global input.
- **Manual lanes.** `ci-lanes.yml` runs only on dispatch: `lane` native runs the nightly host steps, `lane` files runs the `files` test paths back to back for `rounds` (1 to 10) in one job through `pnpm test:focus`, with `XRB_CORE` and `XRB_PLUGIN_API` set to the checkout so embedded plugin owner tests and their panel fixtures run. It publishes no `CI required` check.
- **Control-panel file deadline.** Each test worker gets eight minutes from the time it starts, not from when the group queues the file. The isolated test runner stops a timed-out worker, logs its repository-relative file and any active test names, and preserves the failure for the shared recorder to rerun later. The slowest measured healthy file takes under six minutes; the job deadline remains a fallback.
- **Embedded browser diagnostics.** The Embedded public boundaries job puts owner browser profiles on the runner’s temporary drive and uploads their failure traces alongside those from its core fixtures, outside the test runner’s scratch cleanup.
- **Mesh supervisor.** Each control-panel group restores the supervisor build from `actions/cache`, keyed on `native/mesh-supervisor/**` and `native/cmake/**`; a hit skips the configure and build.

The tree skip compares trees, not commits: a squash merge creates a new commit, but its tree equals the tested tree only when `main` did not move past the pull request's base.

## Nightly regression and triage

The scheduled run (01:17 UTC) is the full regression: every job runs, including **Host build and tests** and the control-panel groups. Each failed job names its failing tests with the node test runner's `✖ failing tests:` block, and each failing test job uploads `failed-tests.json` as the artifact `failed-tests-<job>`, listing the failing files (the bisect's input) and one record per test (file, line, test name and job); a control-panel group uploads `failed-test-names-control-panel-<group>` instead, and the planner's rerun record is `failed-tests-<job>-<group>`, written by the shared record step. A job whose failure names no node test uploads one record naming the job.

The **Nightly triage** workflow runs after a failed scheduled run on main:

- A new failure opens one draft pull request `fix/nightly-<date>`, labelled `nightly-failure`, with an OpenSpec change scaffold. Its body links the run and names the failed jobs. Its triage comment holds the failing test names per failing job, the failed steps, the last 40 log lines of each failing job, the merges on main since the last green nightly and the bisect. It never merges, marks ready or arms auto-merge.
- A later failure while that pull request is open, and the next green night, are comments on it.
- Every failed scheduled run on main with an earlier green night bisects up to five failing test files, repeat failures included, one file at a time, between that green night and the failing commit, inside the triage job. The shared workflow runs the bisect on Windows (`runs_on`), with `bisect_setup_command` (pnpm install and the mesh supervisor build) before `bisect_command` at each commit, both set in `.delivery/ci.json`. Each file must fail at the failing commit and pass at the green one, or it is reported inconclusive. The comment names the first failing merge for each file, or says why the bisect was inconclusive. The bisect is bounded to 40 minutes.

Run the triage by hand with a run id: dispatch **Nightly triage** from Actions with `run_id` set. Only a scheduled run on main triages automatically.
