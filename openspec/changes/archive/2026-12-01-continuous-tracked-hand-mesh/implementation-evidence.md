# Tracked-hand mesh continuity acceptance

## Evidence-first order

The approved implementation began with diagnostics only; retention was unchanged. The baseline uses plan commit `eee6381` plus opt-in instrumentation delivered in `9ef415f`. All four real-processor baseline captures completed before the retention edit. The measured residual-gate regression then failed for both negotiated client versions before the fix and passed afterward.

The retained-visual implementation is in `fb67bd2`. Final after-captures were repeated with that committed runtime, without intervening production-code edits. The last delivery commit adds only regression coverage, documentation and task completion.

## Method and scope

All four consumer/processor combinations were **recorded replay, not live camera**. The first 30 seconds following the first hand in `rig-2026-10-08.hands` supply unchanged recorded positions and scores; each timed capture lasts 25 seconds after processor preparation. Playback clocks are mapped to the current session. Scheduling/startup differs between runs, so denominators are reported rather than pretending frame-for-frame paired transport.

Processor A and processor B are the two separately installed production mesh processors. They run sequentially on CPU, through catalog discovery, checked isolated runtime copies, the native contained supervisor, private pipes and the real mesh gateway. No fixture mesh generator stands in for either processor. Actual `onBeforeRender` events distinguish attached surfaces from drawing. Private processor identities, scripts, per-frame logs and raw host logs stay in task proof storage, not public commits.

Hands uses the actual page/view/render loop with replayed provider packets admitted through its live-consumer ingress. Its ordinary retained-replay UI is intentionally skeleton-only and was not relabelled as a mesh test. The app is a disposable SDK AppRuntime/WebGL scene in an installed native desktop host, using its actual replay provider and authenticated host channel, not a fake socket or fake renderer. A measurement-only bridge alias adapts that older installed host to the current runtime name. Current runtime modules are freshly transpiled/served, so no old app bundle is used. This is not a native-host rebuild, an owner's specific application, or live-camera acceptance.

A tracked denominator starts at the first actual mesh draw for each sampled-hand lifetime and ends on actual sampled loss/input reset. Before-first-fit and whole-input loss intervals are separate. A mesh-side token recreation does not restart this denominator: doing so would incorrectly exclude reacquisition gaps while the skeleton still draws. The replay has one identity/side and no side swaps. Counts are hand-renders, not processor replies or optical scanout measurements.

## Measured result

| Consumer / processor | Before dropped / tracked post-fit | Before visible-to-missing transitions | After dropped / tracked post-fit | After transitions | After pre-first-fit rows |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hands / A | 171 / 674 | 48 | 0 / 687 | 0 | 6 |
| Hands / B | 168 / 677 | 43 | 0 / 690 | 0 | 5 |
| Native app / A | 324 / 1436 | 51 | 0 / 1438 | 0 | 4 |
| Native app / B | 508 / 1441 | 52 | 0 / 1443 | 0 | 6 |

Final after-captures contain **4,258 tracked post-first-fit hand-renders with zero missing mesh draws**. Render cadence is approximately 30 Hz in Hands and 60 Hz in the native app. Total sampled hand-renders before/after are Hands A 691/693, Hands B 695/695, app A 1444/1442 and app B 1447/1449.

### Exact executed branches causing baseline gaps

| Consumer / processor | Hard residual | Recovery/grace | Capture omission | Exchange failure |
| --- | ---: | ---: | ---: | ---: |
| Hands / A | 148 | 23 | 0 | 0 |
| Hands / B | 146 | 22 | 0 | 0 |
| Native app / A | 171 | 21 | 70 | 62 |
| Native app / B | 337 | 35 | 73 | 63 |

These columns attribute missing renders to the preceding exact client decision, not to an inferred age percentile. Each native baseline recorded two 1-second request timeouts; the ensuing whole-client invalidations erased otherwise valid skin until a replacement fit. Capture omissions also erased skin before the app skeleton's existing grace expired. In Hands, whole-empty packets reset both drawings, so those input-loss intervals are not mesh-only gaps.

The main common cause is the retained-loop policy: deleting a validated surface when maximum post-wrist-compensation articulation residual exceeds 20 mm, or suppressing it at recovery/grace thresholds. Skeleton rendering has no corresponding gate. A later valid processor reply recreates the removed mesh object. This explains the measured gaps with both processors and why the earlier omission-holding/threshold-unification fix was insufficient.

Source-age expiry, weak-anchor rejection, coasting rejection, side swaps and remounts remain useful regression cases; they are not falsely labelled measured causes where these traces do not show them. Processor omissions are a separate supply axis and already preserved geometry before the fix.

## Change and limitations

The shared runtime now retains validated geometry until sampled loss or explicit identity/session/configuration retirement. Every render updates current wrist placement; temporary weak orientation uses the last valid rotation. Failed/malformed exchanges cannot partially replace geometry or erase a valid companion. No skeleton score, support timestamp, gesture or input filtering is modified.

New-result admission and fresh drawing-generation evidence keep their age bound. Fit age remains original, and stale/unsupported/large-residual drawing reports held-fit state rather than invented fresh evidence. App capture-only empty clears are removed; the Hands stream's existing whole-empty/stall resets remain unchanged.

Continuity is not anatomical accuracy. After-run visible source-age P95 is about 67 ms in Hands and 134–135 ms in apps. Visible residual P95 is about 39–40 mm in Hands and 29–31 mm in apps, intentionally no longer clipped by a visibility gate. During long fit stalls, old finger articulation can lag the current skeleton; rigid wrist following does not retarget fingers. Live capture, optical scanout and every application/device combination remain unmeasured. Existing app/runtime bundles must rebuild or adopt the current runtime to receive the change.

## Focused checks

- 65 targeted client/codec/visual/consumer tests pass, zero failures or skips, including an actually contained inert-sidecar integration. Both legacy and modern negotiated paths cover omissions, late replies, old fit age, residual excursions, coasting, weak palms, stable objects, atomic topology rejection and real loss/disposal fences.
- 10 additional focused generation/observation/appearance/live-configuration tests pass, zero failures or skips.
- `pnpm check:types` passes; no full local test suite was run.
- The standalone native mesh supervisor builds successfully. The native host was reused, not rebuilt.
- All disposable processors, native apps, servers and the isolated browser are stopped before handoff.

```sh
node --test packages/sdk/test/hand-mesh-continuity.test.ts packages/sdk/test/hand-mesh-retention.test.ts packages/sdk/test/hand-mesh-isolation.test.ts packages/sdk/test/hand-mesh-drawing-state.test.ts packages/control-panel/test/hand-mesh-policy.test.ts
```
