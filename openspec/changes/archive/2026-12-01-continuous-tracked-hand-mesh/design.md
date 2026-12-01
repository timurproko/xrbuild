# Design

## Context

See proposal.md for the reported symptom. The trace below was recorded before implementation, without claiming a measured root cause at planning time. The approved implementation subsequently added diagnostics and measured both real processors before changing retention; see implementation-evidence.md for the observed branches and before/after results.

### Earlier change and why not repeat it

Commit `eb5a84e` (PR #99, `fix(mesh): unify app and Hands retention`) replaced app 100-ms/10-mm limits and Hands-specific carry with a shared 500-ms/20-mm policy, 400-ms/15-mm recovery and 75-ms hysteresis. It retained per-hand surfaces across valid empty processor results, added hand-lifetime tokens and removed the Hands override. Its documented zero-drop ordinary-motion results used authored geometry and an inert processor, not the two affected real processors. Existing tests deliberately require clearing on coasting, unsupported anchors and exchange failures and require age expiry even while a skeleton remains present. Merely increasing these numbers or adding omission holding again does not address the requested behavior.

### Read-only path trace

1. Native tracking publishes HANDS; app channel maps capture time and admits through `HandFrameIngress` in `packages/runtime/src/index.ts`. Hands admits through `hands-stream.js`, then the same runtime ingress. Correction, size/offset, filtering and prediction precede sampled final poses; mesh must never feed back into them.
2. `HandInput.push()` updates tracks. `sample()` retains each track until its last-seen grace expires (default 400 ms); partial omissions mark a hand coasting rather than removing its skeleton immediately. Joint observations can be unsupported without the complete hand disappearing.
3. Apps sample before interaction/pointer updates and call `handsObject.update(currentHands, panel)`. Hands samples on requestAnimationFrame and calls the same `HandVisual.update()`. Skeleton instances draw sampled hands without mesh-style age, support, residual or coasting gates.
4. After interaction, both consumers call `HandMeshClient.update()` and `HandVisual.updateMeshes()`. SDK modules reexport runtime files; there is not a second SDK algorithm to patch independently.
5. The client copies final skeletons into one executing and one latest pending frame. Negotiated legacy/modern contracts reach the supervisor's authenticated HTTP endpoint. `hand-mesh-run.ts` negotiates the processor contract, handles configuration, writes framed private-pipe requests and validates/returns mesh packets. Slow/retired/not-ready work may return HTTP 204.
6. Client decode validates buffers and identity/configuration. Per-hand topology and surfaces are retained. The next render derives a rigid wrist/palm transform and maximum articulation residual against the original source pose.
7. `HandMeshVisual.update()` removes and disposes any hand absent from the returned surface list immediately; new topology/count recreates its geometry, otherwise only new positions upload. Group visibility is `surfaces.length > 0`, further constrained by drawing toggles and parent attachment. Normals follow the object matrix.
8. The runtime owns the visual, including in React-mounted apps; React runtime disposal retires the app, not individual inference results. Hands itself is imperative. No per-result React remount was found in the inspected path; instrument lifecycle events rather than assuming it is impossible.

### Mesh disappearance inventory

| Location / branch | Mesh effect | Skeleton contrast / measurement needed |
| --- | --- | --- |
| App capture handler calls `observed(ids)` | Missing IDs immediately retire surfaces and tokens; all-empty capture explicitly clears mesh visuals | HandInput can still hold tracks; compare sampled presence with capture presence |
| Hands `pushFrame()` calls `observed(ids)` | Partial omission retires omitted hand | Other sampled/coasting hands can still draw |
| Hands stream empty input or 250-ms stall | Resets ingress and clears both drawings | Not a mesh-only gap; must not count as one |
| Client `shown` filter | Coasting, absent observed ID or failed `meshMotion(h,h)` retires hand | Skeleton draws complete sampled pose despite these mesh-only checks |
| Palm-frame helper | Unknown/changing handedness, unsupported anchor joints, nonfinite/degenerate/collinear palm rejects transform | Skeleton does not use this orientation/support gate |
| Client retained loop | Negative/over-500-ms source age, stale token, failed transform or over-20-mm residual deletes held surface | Tracked skeleton may remain current indefinitely |
| Recovery/hysteresis | Hidden outside 400-ms/15-mm recovery; persistent soft excursion hides at 75 ms | No equivalent skeleton visibility hysteresis |
| HTTP 204 or valid omitted hand | Already preserves held geometry, but does not stop other gates expiring it | Explicitly distinguish supply omission from client deletion |
| Result acceptance | Old source, configuration mismatch or retired token skips output | Skeleton continues independently |
| Decode/topology/transport catch | Invalid packet, wrong association, changed cached indices, HTTP error, body failure or 1-s abort calls whole-client `invalidate()` | One transient failed exchange can erase otherwise valid skin |
| Configuration state | Non-Ready, unequal applied/requested generation or new requested generation invalidates | Distinguish intentional retirement from repeated unchanged state/status |
| Session/profile/reset | Ingress generation or explicit invalidation drops all retained geometry | Real retirement must remain fenced, even if an old render existed |
| Visual surface-list update | Omitted hand is removed/disposed; empty list hides mesh group | Mechanical downstream consequence, not necessarily originating defect |
| Visual controls/lifecycle | Mesh display off, parent detached/hidden, descriptor replacement, Stop or app/page disposal suppresses geometry | Intentional controls and real teardown are not tracked-hand dropouts |
| Geometry recreation/render | Topology/count changes rebuild buffers; material is single-sided, non-culled, depth-cleared hand layer | Check actual draw callbacks and matrices to distinguish valid list from rendered object |

## Goals / Non-Goals

**Goals:** zero missing mesh hand-renders after the first valid fit while that same sampled hand remains visible, for both processors in Hands and a real managed app. Establish the exact before-fix branch from actual logs before editing retention. Preserve current-skeleton placement, immutable source buffers, observation provenance, input behavior and real retirement fences.

**Non-Goals:** changing a processor's solver, acquiring a second camera session, modifying skeleton grace/correction/gestures, exporting private integrations, installing runtimes implicitly, or claiming rigid compensation makes stale finger articulation current. Before-first-fit absence and intentional drawing-off intervals are reported separately, never counted as successful mesh drawing.

## Decisions

### 1. Measure decisions and actual drawing, not inferred reasons

Add an explicitly enabled bounded diagnostic callback/ring buffer in the shared runtime. Each hand-render row identifies monotonic render time/ordinal, capture and sample sequence, hand presence/coasting, client lifecycle token/revision, requested/applied generation, source age, residual, held/fresh status, exact rejection/retirement reason, output-list presence and actual visual/draw presence. Record request/response outcomes and lifecycle events separately and correlate them to subsequent rows. Do not log capability tokens, HTTP authorization, private paths or raw joints. Diagnostics must be off by default and have bounded memory/cost.

Run an isolated task-owned panel/app only with explicitly selected existing installed resources. First record each real processor in Hands and the managed app, including still hands, movement/articulation and brief supply gaps. Save raw per-frame rows and a branch-count summary before making the behavioral fix. A list-only synthetic benchmark cannot establish the defect. If hardware, permissions or prepared runtimes are unavailable, report the exact blocker rather than manufacture a baseline or silently substitute simulation.

### 2. Split hand lifetime, result admission and drawing lifetime

The currently sampled SDK hand is the visual lifetime authority. Capture omissions/coasting are not loss until the existing skeleton path removes/resets that hand. Keep each last validated surface and its immutable source pose through missing/late/empty replies and transient exchange errors. A malformed new result is rejected atomically; it never replaces or corrupts the last valid surface. Tokens/configuration/session fences still prevent old replies reviving retired output.

Keep source-age limits for accepting newly arriving fits and keep original observation/source timestamps. Fit age/residual and worker health remain honest diagnostics, not a per-render instruction to delete a tracked hand's last validated skin. Re-anchor that skin on each render to the current finite skeleton. A weak-confidence flag alone cannot erase a retained visual while the skeleton still draws. If a render lacks a stable new palm orientation, preserve its last valid orientation with current finite wrist translation rather than creating a nonfinite transform or pretending support became fresh. This fallback is per-hand and resets with the same lifetime fences; it does not refresh fit age or create skeleton evidence.

This deliberately changes the old hard-age/residual visual-expiry contract. The alternative of threshold tuning is rejected: it can reduce a particular test's gaps but cannot guarantee continuity for asynchronous supply. Old articulation can remain visible during a long fit stall; report that as held/stale rather than hiding it and misreporting a fresh fit. Genuine loss, identity/handedness replacement, explicit layer retirement/disable, epoch or geometry configuration change and disposal still clear related data. Processor crash/explicit retirement is distinct from a single failed exchange.

### 3. Fix shared policy, keep consumers thin

Apply the measured correction in runtime client/motion/retention code and remove only contradictory capture-driven consumer clears. Preserve Hands' existing whole-session empty/stall behavior and app input lifetimes. Keep one surface per hand and one geometry instance for unchanged topology; no duplicate layers or viewport-only hold timer. Update drawing-state/status integration if its freshness acknowledgement currently masquerades as a visual retirement, without claiming held output is a newly applied fit. No new provider-specific protocol or geometry format is assumed.

### 4. Regression and real acceptance are distinct

Use deterministic SDK client/codec/visual tests for both legacy and modern negotiated paths and their actual result shapes. Include seeded-then-omitted results beyond the former display ceiling, delayed/204 replies, partial two-hand omissions, coasting with a sampled skeleton, temporarily unsupported anchors, transient transport/decode failures, motion and repeated samples. Assert every tracked post-seed render keeps a mesh object and updates its pose; assert no premature disposal or repeated buffer recreation. Counter-tests cover final loss, reset, changed identity/side, generation replacement, disable and disposal, including late replies and an unaffected companion hand.

Repeat the same four real processor/consumer runs after the correction. For each, report total hand-render rows, tracked post-first-fit rows, missing rows, visible-to-missing transitions and per-reason counts. Target: 0 dropped hand-renders while tracked. Include first-fit latency and loss/disable intervals separately, plus age/residual/transport summaries. Preserve raw before/after logs in task proof storage and publish only neutral sanitized summaries. Stop every disposable process before reporting.

## Risks / Trade-offs

- Retained articulation can lag a current skeleton during long inference stalls → identify held/stale output and original fit age explicitly; do not claim new fit accuracy or fabricate support.
- The exact recurring branch is not yet measured → diagnostics and baseline precede correction; preserve a branch-specific failing regression from the observed trace.
- Existing tests/specs intentionally demand several blink-producing behaviors → update the explicit requirements and relevant tests together, retain corruption/retirement controls, and do not weaken unrelated checks.
- A consumer may use an old bundled runtime → rebuild the actual app and verify its served/runtime revision before interpreting any after-run result.
- Hardware/model availability may block one of four acceptance runs → name the blocked cell and do not call the implementation fully device-verified.
- Diagnostic allocation or logging can alter timing → bounded opt-in recording, no synchronous per-frame console spam, and the same instrumentation in before/after runs.

## Migration Plan

No saved profile or HANDS wire migration is needed. After approval: add diagnostics, obtain the real baseline, implement the measured shared correction, update focused tests/docs and rebuild the isolated app before the four after-runs. Rollback is a code revert; no user settings or private runtimes are rewritten.
