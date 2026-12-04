# Tasks

These four groups match the draft PR's Implementation outcomes in order. The plan was explicitly approved before implementation; checked tasks are implemented with their tests. Each group includes its own tests and documentation; the final group covers cross-path integration rather than deferring earlier security checks.

## 1. Published Hand builds freeze exact app admission with the hand snapshot

- [x] 1.1 Extend the selected publisher/package snapshot to retain stable publisher/app identity and canonical HTTPS URL/origin/exact pathname-search-fragment route; add publication/resolver tests for identity consistency, normalization, credential/control/escape/traversal negatives and unchanged embedded/no-Hand behavior.
- [x] 1.2 Freeze versioned admission metadata in the authoritative portable config alongside provider/profile/mesh settings, never ephemeral credentials; test post-resolution publisher/preset changes, direct caller validation and config/metadata equality through staging and installed Desktop ZIP readback.
- [x] 1.3 Retain final closure/hash gates and Embed-independent tracker/CPU mesh inclusion; test missing/changed admission metadata and identical hand payloads across modes, and document the new record, exact-route boundary and legacy skeleton-only behavior in delivery prerequisites.

## 2. Native mesh admission is bound to the owning top-frame document

- [x] 2.1 Add a CEF-independent admission state machine and minimal startup/CEF integration requiring the frozen app record, actual owning browser/main frame and current exact URL; deterministic tests reject foreign origin/frame/browser, same-origin other path/query/fragment, missing metadata and CLI override mismatch.
- [x] 2.2 Issue a fresh one-use post-admission grant bound to host/document/context/route and one consumer epoch, keeping packaged secrets out of static extra_info; test wrong-host/epoch, replayed grant/token/request and same-origin borrowed-function invocation without disturbing the current consumer.
- [x] 2.3 Revoke before navigation/redirect and on same-document address changes, context/render-process loss and shutdown; barrier tests cover navigation during requests, stale grants/replies, reload and return-to-route without revival, with immediate queue/geometry retirement and nonblocking verified owned cleanup.
- [x] 2.4 Preserve responsive launch and prerequisite consent eligibility in the shared integration hunks; test independent Verifying/Preparing and consumer clocks, no late spawn/Ready, consent wait/dismissal when available, and document admission/lifetime semantics plus exact concurrent-file overlap in the mesh contract.

## 3. Published mesh uses bounded authenticated native page transport

- [x] 3.1 Extract common packaged connect/frame dispatch behind embedded HTTP and admitted native IPC without opening a published-origin gateway; add native request-limit/authentication/epoch tests and preserve exact local-origin CORS, processor readiness, geometry validation and cleanup behavior.
- [x] 3.2 Add neutral optional native capability negotiation and a runtime adapter using the existing HandMeshClient limits, decoding and retained-geometry policy; focused SDK tests cover handshake, one in-flight/newest pending pose, abort/timeout, stale replies, malformed/oversized packets and compatible/older host-client combinations with skeleton input unchanged.
- [x] 3.3 Add actual fresh-built CEF HTTPS policy fixtures with isolated certificate trust and local-network exemptions absent; record direct loopback outcomes and demonstrate admitted page-bridge Ready plus usable geometry and continuous skeleton/rendering without browser-wide permission or mixed-content bypasses. If required for that restrictive published lane, carry only its bounded authenticated skeleton channel over the same document bridge and test existing wire decoding unchanged.
- [x] 3.4 Exercise the real CEF negative matrix for cross/same-origin frames, borrowed handler, popup, same-origin other route, foreign redirects, reload, navigation races and replay; assert refused dispatch/access rather than status alone, and document the transport choice and measured policy results without publishing secrets or fixture trust material.

## 4. Existing package and app behavior remains compatible across content modes

- [x] 4.1 Add end-to-end integration coverage for actual online packaged mesh drawing, embedded local mesh, panel-managed descriptors, no-Hand, None/off, missing/tampered mesh, older SDK and network-unavailable content; assert neutral visible text, unchanged skeleton/interaction traces and no unintended provider/process starts, and update README's delivered boundary.
- [x] 4.2 Build the native host and packaged tests in fresh task-owned output, run native host/lifecycle and CEF admission/policy tests plus only directly affected local package/runtime tests, and record exact commands/results and unsatisfied evidence without weakening existing failures or claiming skipped lanes passed.
- [x] 4.3 Wire the new fixtures into the existing native CI lane and dispatch the existing full CI workflow on the pushed implementation head for complete control-panel/desktop-package suites and native coverage; retain all draft outcomes/ticks in order, record exact head/dispatch, stop every disposable app/server and report immediately without waiting for CI.

## Workflow follow-up

- The draft plan was approved before implementation, which remains in the same pull request.
- Keep the PR draft; never mark ready or merge it. Delivery automation owns finalization.
- Local full-suite runs are excluded by the brief's later rules and shared delivery skill. Full package suites run through the explicit head-bound CI dispatch; fresh native host tests and targeted local tests remain required before implementation handoff.
- Private runtime/device/install acceptance is separate; these generic fixtures prove admission, transport and unchanged core behavior, not real tracker accuracy or model distribution rights.
