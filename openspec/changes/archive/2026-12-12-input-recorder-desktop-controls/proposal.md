# Proposal: applied Pause/Resume controls for the Desktop delivered-input source

## Why

PR 189 made a managed Desktop run publish what its document actually received, but it is observation only (`captureReady:false`, `control:{supported:false}`). Recording needs the decision "app Pause = pause in the recording" (decision 8). That needs evidence of when Pause and Resume actually took effect in the document, ordered against the delivered events. A native send or an HTTP echo is not that evidence. This change adds that evidence, so a later PR can write mouse and keyboard tracks into clips. It also fixes the two FOLLOW-UP findings from the review that approved PR 189.

## What Changes

- Fix PR 189 follow-ups first: a late native IME end can no longer lose a commit or let a page-forged end settle a newer composition, and a capture-loss `cancel` can never be published before the down it ends (it waits, or the source faults explicitly).
- Pause/Resume of a managed Desktop run with a delivered source is applied by a private document frame hook that the native observer installs before app scripts. The panel sends a versioned command bound to run, document, source, command id and revision over the existing host control channel.
- The hook applies the edge where events are dispatched in order, and publishes an in-band `control` record on the delivered lane. That record takes a document sequence number, so it is a monotonic half-open frontier with per-kind source-sequence watermarks.
- The panel publishes uncertainty when it sends the command (intent watermark, `pauseKnown:false`). It never backfills, and never resends blindly: it reconciles a lost or held result from the in-band record and the native status. Stale, newer and replacement results are fenced. A result still unconfirmed after five monotonic seconds retires the observation authority (source terminal `control-unconfirmed`) without stopping the app.
- A source reports `captureReady:true` and `control:{supported:true,…}` only when its genuine initial applied state, its valid clock mapping and its supported enabled kinds are verified, and no control is pending.
- Coverage: the real software-rendered CEF fixture (extending PR 189's `delivered-input-tests`) plus authenticated panel fixtures for both edges, lost and held results, equality at the frontier, servicing while frames are held, and expiry.
- Still no clip writing, no recorder eligibility for digital kinds and no visible UI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `input-capture-targets`: applied Desktop control receipts and frontiers, uncertainty, fences and retirement, and capture readiness that depends on applied controls. IME and capture-loss ordering guarantees.

## Impact

Native host: `delivered_input.cpp/.h`, `delivered_observer.h`, host channel (a new command id next to `kSetPause`), `main.cpp` routing, and the `delivered-input-tests` fixture. Panel: `delivered-app-input.ts` (control state, events, validation), `host-runner.ts` (`setPaused` routing, capture target pause state), plugin-api type exports, `docs/desktop-delivered-input.md`. Runs without a delivered bootstrap, hands sessions, legacy `kSetPause`/`kPause`, the runtime `frame-pause`, clip formats, settings and UI stay unchanged.
