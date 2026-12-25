# Design

## Context

See `proposal.md` for motivation. `packages/runtime/src/index.ts` constructs `HandMeshClient` with defaults of 100 ms age, 10 mm residual and no carry. `packages/control-panel/ui/features/hands/hands-view.js` overrides to 500 ms, 20 mm and 250 ms. SDK mesh modules are compatibility reexports of runtime modules, so the shared policy belongs in runtime, not a second SDK copy.

The client already retains per-hand source geometry across valid replies that omit a hand. Its optional carry stores the last drawn surface/transform, bypasses subsequent pose checks and is not cleared by every invalidation path. This behavior cannot become the shared safety policy unchanged. The protocol's `meshMaxAge` also gates service responses, so changing only the render gate would still discard useful fits upstream.

Existing benches use synthetic authored tube geometry. The virtual bench uses 18–33 ms end-to-end delay with 80 ms tails; the wall bench injects 3–10 ms worker delay plus actual pipes/HTTP/browser costs and requires historical baseline files. The wall bench currently exercises Hands' override rather than the app's defaults. Documentation reports previous fast HTTP-to-headers P50/P95/P99 of 26.5/33.3/44.5 ms, not fresh measurements or full source-to-render latency.

## Goals / Non-Goals

**Goals:** Attribute missing hand-renders before changing defaults; make visibility behavior consumer-independent; bound both articulated staleness and visibility transitions; preserve immutable source geometry, current wrist placement and generation evidence.

**Non-Goals:** Fix processor-side confidence/fit rejection, introduce finger warping, alter skeleton filtering or interaction, start real capture, install models, or claim synthetic attachment equals anatomical fit. No private source or plugin identities enter public artifacts.

## Decisions

### 1. Measure paired policies before selecting constants

Extend the existing virtual and wall benches rather than inventing a disconnected acceptance formula. Compare the current app policy, the exact current Hands policy (including frozen carry as a labelled baseline), and the proposed shared policy. Use still/normal/fast motion and severe articulation at 30/60 Hz, with two independently omitted hands, isolated omissions, omission bursts, stalled worker, threshold noise and transport tails.

Use a neutral CPU-heavy profile with 11–15 ms median worker round trip and about 23 ms P95, plus a lightweight profile near 1 ms solver cost and transport; exercise a separately labelled slower accelerator profile without inventing measured timings. Distinguish solver, worker round-trip, HTTP headers, body decode and original-source-to-render age. Do not inject a measured round trip as pure compute on top of the same transport cost. Remeasure contained real transport; use raw measured distributions for virtual replay when available, retaining percentiles and environment details.

Record every measured hand-render after warmup: whether a worker returned geometry for that hand, last supplied source age, current compensated residual, visibility, missing/no-result, age-only, residual-only, age-and-residual, safety and transport rejection. Keep omission events and client rejection events as separate counters; a worker omission need not cause an unavailable render if a safe held mesh exists. Report joint attribution rather than pretending overlapping causes are exclusive. Include visible age/residual P50/P95/P99/max, wrist attachment error, transition rate and longest dropout. Start/end warmup and denominator rules must match across policies.

### 2. One runtime policy with bounded recovery and grace

Introduce an immutable runtime-owned default policy (for example `hand-mesh-retention.ts`) consumed by the mesh client, protocol age helper and motion checks as appropriate. Both production consumers use that default; Hands removes its local literals. Keep any supported explicit client customization validated and separate from the standard policy, without creating a second production default.

The accepted preview values are the measurement reference, not permission to hide stale geometry. Start the candidate sweep with a hard source-age ceiling of 500 ms, hard compensated residual ceiling of 20 mm and a grace budget no longer than 250 ms. Use stricter recovery/soft thresholds within that envelope, initially 400 ms and 15 mm. Select the least permissive measured candidate that keeps ordinary motion well below five percent unavailability while bounding visible residuals; document any recommendation differing from the accepted preview. Final selection after measurement: 500-ms hard age, 400-ms recovery age, 20-mm hard residual, 15-mm recovery residual and 75-ms grace. Measured-latency replay with omissions at 30 Hz produced fast unavailable fractions of 5.75%, 3.58% and 1.83% at 250/350/500-ms age caps; still was 5.33%, 2.83% and zero. The 500-ms cap is the least permissive tested candidate eliminating still dropout while keeping ordinary moving loss below two percent. The final paired wall run had zero shared still/normal/fast loss with and without mixed omissions, versus 7.67% and 13.46% fast loss under the app baseline. Hard residual checks intentionally retain severe-articulation fallback; the selected grace is shorter than old frozen carry and always revalidates the current pose.

Track hidden/visible/grace per hand. A visible hand crossing a soft limit starts a monotonic bounded grace window while every render still revalidates the immutable source against current identity, palm and hard limits. Recovery inside the stricter limits clears the excursion. Persistent excursions fall back when grace ends; hard limits always win immediately. A hidden hand returns only on a current valid fit satisfying recovery limits. Never refresh source age or the grace timer on repeated missing results or repeated invalid renders. Consider elapsed time rather than frame counts to avoid different 30/60 Hz behavior. This replaces frozen last-transform carry; simply copying preview `setDrawLimits` is rejected.

### 3. Safety invalidation is outside hysteresis

Centralize clearing of held geometry, carry/visibility state and drawing evidence on identity/handedness changes, observed hand removal, epoch/revision or settings/pose generation changes, unsafe/unsupported anchors, coasting/loss, malformed or failed exchange and close. A large compensated residual immediately drops the surface; a large rigid wrist translation alone does not. Recompute transform, residual and source age for any retained surface every render. Reacquisition must not reuse retired topology or revive a prior generation's state.

The protocol dispatch allowance must accommodate the shared retention ceiling using the existing bounded `maxAgeMs` contract. Keep watchdog, byte/topology validation and one-in-flight/newest-pending scheduling separate; no protocol-version or native ABI change is intended. Drawing-state evidence must reflect only currently drawable surfaces under the same policy.

### 4. Regression at the consumer boundary

Add a regression that drives equivalent app-default and actual Hands client construction with identical clock/transport/pose sequences and compares visibility, selected policy and invalidation behavior. It must fail if viewport-local policy literals return; checking two imports of the same constant alone is insufficient. Add deterministic threshold/grace/recovery, omission, far-residual, degenerate-palm, identity, epoch, generation, late response, stale drawing-evidence and disposal cases. Run only the focused SDK mesh and applicable panel tests, plus explicit benches and OpenSpec validation.

## Risks / Trade-offs

- Longer reuse retains old finger articulation even with perfect wrist anchoring → report visible residual/age distributions and hard maxima; reject stale or detached surfaces rather than maximizing visibility at any cost.
- Worker omissions dominate real-provider flicker → separately report omission supply and retention loss; do not claim to fix a separate processor task or modify private plugins here.
- Synthetic tube skins do not measure anatomical fit or real-device confidence → label evidence honestly and state real-rig confirmation remains necessary if no approved capture is available.
- Slow accelerator timing is unspecified → label stress assumptions, never call guessed timing measured performance.
- Carry changes may invalidate tests that currently expect coasting retention → replace those expectations with the explicit safety requirement and document the behavior change.
- Headless timing and shared machine contention can skew paired results → record actual distributions and environment, use identical schedules for policy isolation, and preserve raw rows outside the checkout in the task folder.

## Migration Plan

First land instrumented benches without changing production policy. Then implement the shared policy and safety state machine with targeted regressions. Finally run paired measurements, select/document constants, update the delta with concrete selected limits and add policy-parity coverage. There is no user-data migration. Rollback reverts the runtime and viewport change together to avoid restoring drift. Every disposable server, worker and browser must stop before handoff; report immediately after publication without waiting for CI.
