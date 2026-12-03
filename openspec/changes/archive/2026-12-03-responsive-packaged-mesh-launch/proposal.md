# Proposal

## Why

Cold process creation currently holds the packaged mesh lifecycle mutex, preventing an already-listening gateway from answering the SDK's initial connection and delaying status, watchdog inspection and Stop retirement. The startup smoke also conflates cold process creation with a one-second deterministic preparation deadline, while failure measurements misleadingly leave preparation time at zero.

## What Changes

- Move blocking supervisor creation and bootstrap outside the short state lock, with a reserved launch generation, contained suspended creation and a checked publication/resume fence.
- Keep job and pipe ownership alive until cancelled late work is terminated and drained; retain the existing independent verification, preparation, consumer and frame budgets.
- Report the precise timeout cause and elapsed verification, preparation and consumer time, including failures before Ready.
- Separate finite cold-start smoke allowances and heartbeat-based waits from injected-clock deadline tests; add delayed-spawn, cancellation, supervisor-worker and real SDK regressions.
- Preserve existing authentication, epoch retirement, exact inventory, processor readiness and skeleton fallback behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: specify responsive packaged launch and cancellation during blocked process creation, plus phase-attributed failure measurements.

## Impact

Primary implementation: `native/host/src/packaged_mesh.cpp`, its test-only hooks in `packaged_mesh.h`, and `native/packaged-mesh-tests/main.cpp`. Additional focused regression support may touch the standalone test CMake, test-only supervisor seams, a new native/SDK fixture and the existing native package fixture; document semantics in `docs/hand-mesh-plugins.md`.

No dependency upgrade, SDK timeout change, preparation-clock deferral, worker prewarming, provider ABI change or model/device startup is proposed. Keep `native/host/src/main.cpp` and `native/host/CMakeLists.txt` unchanged unless a narrowly justified test registration is unavoidable. Concurrent first-run work now overlaps packaged mesh source/header and test runner; preserve its prerequisite gate, snapshot acknowledgement and separate consent wait semantics. Full package suites and native CI run on the implementation head, not as a reason to run the full local repository suite.
