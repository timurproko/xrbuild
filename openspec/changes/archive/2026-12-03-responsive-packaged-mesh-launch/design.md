# Design

## Context

See `proposal.md` for motivation. The native gateway listens before returning its descriptor, but `packaged_mesh.cpp` holds `phaseLock` across pipe setup, supervisor creation, bootstrap and the start write. The same mutex guards gateway requests, status, measurements, watchdog inspection and Stop's first retirement step. Preparing already begins after exact hashing and before process creation: that ordering is correct.

Read-only diagnosis evidence measured supervisor creation at 828 ms followed by preparation expiry at 1,015 ms; a controlled five-second host launch stall blocked a parsed connection until after the client timed out. A warm run reached Ready at 625 ms. These measurements establish the locking and smoke-budget defects, not an operating-system cache or security-product cause. `preparationMs` is currently assigned only at successful Ready.

The fixture's common manifest requests 1,000 ms and several readiness waits use fixed sleep counts without heartbeats. Existing injected clock and verification seams provide a basis for deterministic coverage. The SDK's initial connect deadline remains two seconds and frame transport remains one second.

## Goals / Non-Goals

**Goals:** short state transitions; explicit launch-generation ownership; containment from birth; prompt cancellation retirement and watchdog decisions; accurate terminal diagnostics; finite, unwarmed cold smoke distinct from deadline policy.

**Non-Goals:** changing verification or product preparation limits, moving the preparation clock after worker launch, retrying SDK connect, changing the provider/skeleton ABI, changing mesh retention, solving unrelated Hands pinch/drag or worker-output failures, provisioning real processors/models, or implementing first-run consent.

## Decisions

### 1. Reserve, create suspended, fence, then publish

- Under the state mutex, recheck verified eligibility, record verification duration, enter Preparing, set its origin and reserve a monotonically retired launch generation. Start charging preparation before pipe/process/bootstrap work.
- Own launch-local job reference, pipes, process and thread handles with deterministic cleanup. Keep the owned job valid until both the preparation task and all late process creation have settled; Stop must not close a handle still used by a pending create call.
- Outside the state mutex, construct the pipe/attribute/bootstrap data and create the supervisor suspended in the owned job using the existing explicit inherited-handle and job lists. Check containment before execution. Blocking bootstrap/start writes also stay outside that mutex.
- Reacquire the mutex only for the short active-phase/generation/deadline check, handle publication and authorized resume. No blocking process call, pipe write, join or job-drain wait is permitted there. Recheck elapsed budgets at publication rather than relying solely on the watchdog's next tick.
- If retired, never resume or publish the late process. Terminate/drain its exact owned job/process and close local handles. An exception follows the same ownership cleanup; failure cannot resurrect a retired generation.
- Stop and timeout invalidate eligibility under the short lock, notify waiters and cancel outstanding I/O/terminate published owned work outside it before joining/draining. A concurrent Stop may await an outstanding OS create call's return for verified cleanup, but its retirement, status inspection and watchdog must not wait on that call's state lock. Do not promise that an arbitrary OS call can be forcibly interrupted.
- Preserve the reader's Ready identity/settings/capability fence. Starting a process or finishing a write is never readiness. Reader and writer lifetime must be settled before destruction, and a late error cannot overwrite an existing terminal failure.

Simply unlocking today's spawn block is rejected: it removes the documented no-late-launch fence and exposes handle lifetime races. Moving Preparing after spawn or extending the SDK timer hides the defect and grants unaccounted startup time.

### 2. Attribute terminal failure once

Centralize the existing watchdog predicates into a budget decision evaluated while holding state, with stable cause values for verification, preparation, initial-consumer, active-consumer and frame. Use a documented priority in that order if several expire together; deterministic tests isolate each condition. Retire and freeze the original failure snapshot atomically before performing external cancellation or job termination.

Keep the existing verified file/byte and duration keys, but make elapsed verification/preparation meaningful during their phases and freeze actual spent time on failure, including failure before Ready. Add explicit failure phase, timeout cause, consumer-admitted state and consumer elapsed milliseconds; use the original initial-consumer origin or last admitted heartbeat as appropriate. Fields for phases not entered remain zero. Ready freezes preparation at acknowledged readiness, not at a write. Cleanup does not inflate frozen failure durations. Reasons remain bounded and identify the budget without leaking paths or credentials. Generic metadata/inventory/transport failures stay distinguishable from timeout causes.

### 3. Test-only barriers control the races, not production behavior

Extend the existing native test hooks with launch-stage barriers and observations for reserved, created-suspended and published/resumed states. Compile all test authority out of the product. A separate test supervisor build can hold before worker creation/resume through fixture-owned events; production supervisor arguments/bootstrap contract remain unchanged. All waits and test drivers have wall-clock fail-safe deadlines and release barriers on failure before joining.

Required deterministic matrix:

1. Hold host launch outside state for more than two real seconds. Repeated authenticated connect and empty-frame heartbeats return Preparing within the unmodified client window; status/measurements remain promptly available. Release within budget and require Ready and valid geometry.
2. Repeat with the 1,000-ms fake preparation budget: advance just below/above its boundary with heartbeats. Assert preparation attribution, frozen elapsed values, no late Ready and verified empty ownership.
3. Hold supervisor worker creation/resume, advance the fake preparation clock just below/above deadline, and assert readiness requires identity ACK; progress cannot renew the allowance and late work drains.
4. Stop or expire at both host launch barriers, including creation returning after retirement. Observe prompt retirement/status independently of Stop's final drain; after release assert zero resumes/publications for a cancelled generation, no descendant leak and no false Stopped.
5. Retain long-verification coverage, then combine it with stalled launch and heartbeat across both phases. Retain hash/membership/link/case negatives and isolate verification, 30-second initial consumer, two-second active consumer and two-second frame failures.
6. Replace the existing real-time endless-progress deadline case with injected-clock progress coverage that waits for observed progress before advancing time, so it actually proves non-renewal rather than merely timing out a cold spawn.

### 4. Separate cold smoke from policy tests

Keep the common tight manifest and dedicated fake-clock cases at 1,000 ms. Derive only startup-smoke manifests with a proposed 10,000-ms finite preparation allowance and 15,000-ms per-launch overall wait. The measured controlled Ready at 3,110 ms gives roughly threefold margin; this is a fixture choice, not a new product timeout or proof of a universal cold-launch bound. Record actual supervisor launch and Ready times to assess that margin on the fresh build.

Use a shared readiness helper with monotonic deadline, valid consumer heartbeats below the two-second lease, and immediate exit on terminal failure. Apply it to ordinary/delayed/defaulted startup smoke rather than merely increasing sleep counts. Keep an enclosing finite subprocess deadline; account for the regression matrix and bounded cleanup explicitly in the native package fixture if the existing 60-second allowance is insufficient. Fresh copied executable paths and isolated run directories exercise first launch without prelaunching or warming the worker. Never evict system caches or change system security settings.

### 5. Exercise the real SDK against the native gateway

Add a focused native fixture mode and Node/browser driver with fixture-owned control IPC for the launch barrier. Instantiate the actual `HandMeshClient` against that native gateway, preserve the origin/authentication contract and its real two-second abort timer, and pump final-pose frames during the stall. Assert successful initial negotiation in Preparing, no connect error, then Ready and decoded geometry after release without re-instantiation or reconnect. Keep a negative genuinely unresponsive gateway test. Production SDK code/timers do not change; any browser used is an isolated disposable instance closed by the driver.

### 6. Keep concurrent first-run work composable

PR 119 was inspected at `983d983aaf8f85af1b13c6d936edd540366c9e58`. Unlike the earlier diagnosis snapshot, it now overlaps `native/host/src/packaged_mesh.cpp`, `native/host/src/packaged_mesh.h` and `native/packaged-mesh-tests/main.cpp`. It also changes `main.cpp` and host CMake; this plan avoids those latter files where possible.

Preserve its optional factory/API, prerequisite wait between verification and Preparing, eligibility/evidence ACK checks and consumer-origin rules. Launch reservation belongs after prerequisite eligibility, never before user consent. Watchdog attribution must retain its AwaitingPrerequisite exemption and post-consent consumer origin; do not start a no-consumer deadline behind a dialog. New test hooks stay in their test-only region without replacing the factory. Append launch-specific tests rather than rewriting the worker or prerequisite cases. These hunks may need a small textual conflict resolution, but neither merge order may remove the other's lifecycle behavior. Report the exact shared files actually edited at implementation handoff; do not merge base solely to refresh overlap provenance.

## Risks / Trade-offs

- Outstanding OS creation cannot be joined instantly → immediate retirement is distinct from verified Stop completion; retain ownership until late creation drains, never report false success.
- Synchronous pipe cancellation and handle closure can race → single launch-local ownership, generation fence and ordered join/transfer; exercise cancellation before and after suspended create and bootstrap.
- Test barriers can deadlock on assertion failure → bounded waits, failure-safe release and external process deadline; always stop disposable processes before handoff.
- Native CI's unrelated live-session failure may skip later host checks → dispatch on the implementation branch and report exact head/step execution honestly; independently run focused native checks rather than claiming a skipped host pass or fixing unrelated assertions.
- Existing prerequisite integration changes shared predicates → preserve its wait/evidence behavior and document manual conflict resolution in both merge orders.

## Migration Plan

No manifest or persisted-state migration is needed. Rebuild the host and tests; existing packages need the rebuilt host to gain the locking fix. New diagnostic keys are additive. Reverting the implementation restores the prior behavior without rewriting user state.

After approval, use a fresh standalone and full host build, run native host/lifecycle checks at least three bounded times with fresh run copies, and retain first-run launch/Ready measurements. Run only the focused SDK/native and directly affected package tests locally, not the full repository suite. Explicitly dispatch the existing CI workflow on the pushed implementation branch so the full control-panel and desktop-package suites plus the native lane are selected while the PR remains draft. Record dispatch/head immediately and hand off without waiting for CI or the bot. Read default-head health once before final publication. No device, private workspace or real model is required.
