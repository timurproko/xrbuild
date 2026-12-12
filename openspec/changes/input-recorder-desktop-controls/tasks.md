# Tasks: applied Desktop Pause/Resume controls

Read design.md "Start here" first. Synthetic events only; no clip writing, recorder digital eligibility or UI.

## 1. PR 189 follow-ups: late native IME ends and capture-loss ordering are safe

- [x] 1.1 Keep a DOM-ended unsettled composition pending across the next trusted compositionstart (bounded FIFO), settle native ends oldest-first, discard unmatched native ends at each composition boundary, and fault `ime-end-lost` instead of dropping; add the held-native-end and stale-end-plus-forged-end fixture regressions.
- [x] 1.2 Move capture-loss ordering into the observer (count dispatched trusted transitions against native `after`), fault `capture-order-lost` at the 250 ms deadline instead of publishing an early cancel, document it, and add the delayed-down fixture regression next to the in-order case.

## 2. The private document frame hook applies Pause/Resume and publishes in-band applied frontiers

- [x] 2.1 Install the observer's own rAF/cAF hold before app scripts for bootstrapped runs, with document lifetime independent of observation authority; stop publishing `kPause=1` to such pages; leave other runs on `kSetPause`/`kPause`.
- [x] 2.2 Add the `kSetAppliedPause` command and status query with run/document/source/command/revision validation, the `app-delivered-pause` private message, in-band `control` applied/refused records consuming document sequence with per-kind watermarks, `kPauseApplied` echo after native acceptance, and the genuine initial applied state in grant/register.
- [x] 2.3 Extend `delivered-input-tests` and its Node fixture: both edges with events around them, frontier equality, control serviced while frames are held, navigation re-registration with applied state, refused stale/other-document commands, no page `kPause=1`.

## 3. The panel publishes uncertainty at intent, reconciles lost or held results and retires unconfirmed authority after five seconds

- [x] 3.1 Add `DeliveredProducer.control` with intent watermark, `known:false`, handle intent events, broker validation of `control` records, duplicate/conflicting command handling, stale/newer/replacement fences and status reconciliation without resend.
- [x] 3.2 Route `host-runner.setPaused` through it for bootstrapped runs, derive capture `paused`/`pauseKnown` only from receipts, and retire the source with `control-unconfirmed` after 5000 monotonic ms while the run keeps going.
- [x] 3.3 Unit tests with an injected clock for both edges (lost result, held 1.5 s then confirmed without backfill, held past 5 s, newer refused while uncertain, stale ignored, duplicate cached, replacement) and the authenticated host-runner plus native-fixture panel test.

## 4. Sources report captureReady:true only with verified applied-control participation

- [ ] 4.1 Widen `DeliveredSource.captureReady`/`DeliveredControl`/`DeliveredEvent` types and plugin-api type exports; compute readiness from registration, clock mapping, initial applied state, supported enabled kinds and no pending control; keep the recorder refusing digital kinds with the clip-integration reason.
- [ ] 4.2 Update `docs/desktop-delivered-input.md` (controls, frontiers, retirement, IME/capture-loss faults, acceptance limits) and the recorded-input contract delivery notes.
- [ ] 4.3 Build every native target fresh and pass the CI-critical gates listed in design.md checkpoint 5; record exact results in the PR report.
