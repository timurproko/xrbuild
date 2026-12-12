# Desktop delivered-input source

A managed **Desktop** run with enabled mouse or keyboard input provisions a separate authenticated read-only native source. The current main document must match the core launch's exact root/approved-child route. Its source appears in `deliveredAppInputV1.sources()` after the private renderer handshake; valid clock mapping makes it observable even when input is idle. Ordinary browsers, packages, foreign frames/routes and retired documents cannot register it.

This is observation plus applied Pause/Resume, not clip capture or playback. The recorder still refuses enabled digital capture: writing mouse and keyboard tracks into clips is a separate follow-up. No visible per-kind UI is added.

## Applied Pause and Resume

**The hook.** For a run with this source, the observer installs a private document frame hook before app scripts. It wraps `requestAnimationFrame` and `cancelAnimationFrame` with the same semantics as the runtime frame pause: held callbacks are requested again on Resume, and the last frame stays on screen. The hook lasts as long as the document, so retiring observation neither releases nor freezes frames. The host never publishes `kPause=1` to such a page, so there is no second, unwitnessed hold. Runs without the source keep `kSetPause`/`kPause` unchanged.

**Limits of the hook.**
- An app that replaces `requestAnimationFrame` after load bypasses the hook, as it bypasses the runtime hold.
- The new document of a paused run renders frames until its grant applies the hold.

**Commands.** The panel sends `kSetAppliedPause` (108) on the host channel: `{version:1, runEpoch, documentEpoch, sourceEpoch, commandId, revision, baseRevision, paused, authority}`.
- `authority` is the hex SHA-256 of `xrbuild.applied-pause.v1:` and the observation bootstrap token. Only the panel holds that token; the app page is an ordinary host-channel client and never sees it. A command or status query without the right authority has no effect and gets no answer.
- The host requires the current document and source, `revision == applied + 1` and `baseRevision == applied`, with one pending command at a time.
- A duplicate id with identical content returns the cached receipt. A reused id with different content is refused as `conflict`.
- Other refusals are `stale-document`, `revision`, `pending`, `document-replaced` and `document-retired`. A refusal consumes no state.
- The hook applies the edge in its own renderer task, after every event already dispatched. Controls are still serviced while frames are held.

**Receipts.**
- The hook publishes an in-band `control` record that takes the next document `sequence` and carries per-kind `sourceSequences` watermarks. This is a half-open frontier: a publication with a lower sequence precedes the edge, a higher one follows it, and the record itself classifies no input.
- The host then sends the result as `kPauseApplied` (20) to the connection that sent the command, and to no other client. Results are never broadcast or retained for late joiners. `kAppliedPauseStatus` (109, `{commandId, authority}`) answers with the cached receipt, or with `pending` or `unknown` plus the host's applied state. Without a `commandId` it answers `current`: the document the hook serves now (`documentEpoch`, `sourceEpoch`, or null before any document registered) and the applied state. A panel whose observation retired, or never registered, uses it to address the current document, including after a navigation.
- A grant carries the run's applied state. The hook applies it before `register`, and `register.control` is the only initial receipt.

**Uncertainty, reconciliation and retirement.**
- At intent the producer publishes a handle event `{kind:'control', phase:'intent', afterSequence}` and `control.known:false`, and the run's capture state becomes `pauseKnown:false`.
- Input after `afterSequence` stays unclassified until the matching applied record. Consumers exclude it and never backfill it.
- A lost or held host result is reconciled from the in-band record, or by one status query. A command is never resent.
- A newer command is refused (409) while one is uncertain. Results whose run, document, command or revision is not current are ignored and counted.
- If no applied record arrives within 5000 monotonic ms of intent, the source ends with terminal `control-unconfirmed` and leaves discovery. The app, its run and the host channel keep running, and later commands still change state only through receipts.

**Readiness.** `captureReady` is true only while all of these hold:
- the source is registered with a valid clock mapping;
- the control state is verified, either the registration's initial state or a later applied record;
- every enabled kind is a supported mouse or keyboard kind;
- no control is pending;
- the source is not retired.

Legacy echoes and host results never grant readiness, and readiness does not enable clip capture by itself.

The selected extension's optional Node capability exposes `sources()`, `subscribeSources(listener)` and `observe({sourceId,sourceEpoch,documentEpoch},{signal?})`. A handle has `startAfterSequence`, one pending asynchronous `read()` and `close()`. Snapshots/events are immutable owned copies. The browser-safe type-only `@xr-build/plugin-api/delivered-input` entry exports no runtime or registration/injection functions. Discovery/observation opens no device, starts no app and acquires no capture/replay reservation.

The native observer is installed privately before app scripts. It observes trusted main-document dispatch, not CEF enqueue or the downstream interactor. App/hand-generated untrusted events are excluded. Physical keys remain distinct from text/edit/composition/paste transactions. Editing intent is not a committed edit; each transaction declares one authoritative route. No field value snapshot, field-specific filtering or independent clipboard read is used. Reading the data on an app-delivered paste event is distinct from reading the system clipboard independently.

`captureStage:document-dispatch` declares the chosen observation clock. `sourceTimeMs` is monotonic document dispatch time mapped to native QPC by `documentClock`; `eventTimeMs` separately retains the original DOM timestamp (or null for native lifecycle boundaries). Native-created key timestamps and renderer-created edit timestamps can differ in stage/order, so they are not silently substituted for dispatch time. `observedMs` is native QPC at observation, `arrivalMs` is panel receipt, and `clockMapping` carries QPC-to-panel offset/uncertainty. Per-kind source sequence and total document sequence remain separate.

The host window forwards only messages it receives itself: absolute move, left/middle/right buttons (a held button keeps mouse capture for drags), vertical and horizontal wheel, keys and characters, and IME composition/commit/cancel (Imm32 composition strings, rendered by the page; the default composition window is hidden). Mouse input requires the run's mouse input; keys and IME require its keyboard input. Extra (X1/X2) buttons are not delivered by the windowless browser, so the app never receives or reports them. Chromium dispatches the IME `compositionend` untrusted, so it proves nothing alone: a composition commits or cancels only when the private native lane reports its own commit/cancel text and the document has reached that text through trusted updates followed by an end. A page-dispatched end cannot commit provisional text. Native composition starts travel on the same private lane as native ends, so a native end received before the latest native start belongs to an older composition: each trusted `compositionstart` discards such ends, and a stale end can never settle a newer or page-forged end. A composition that the document has ended but whose native end is late stays pending across the next trusted start and is published first (its transaction closes after the newer one opened; at most two are open). If it is still unsettled at the following start, the source ends with terminal `ime-end-lost` instead of dropping the commit. A blur boundary still ends open compositions explicitly. Native mouse-capture loss is published as an explicit `cancel` boundary (`reason:'capture-lost'`), never as an invented up. The renderer observer orders it: native sends how many button transitions it sent to the document before the loss, and the observer publishes the cancel only after it has dispatched that many trusted transitions (published or filtered). If native's 250 ms deadline passes first, the source ends with terminal `capture-order-lost`; a cancel is never published before the down it ends. One shortfall is explained instead: transitions aimed at a child frame (iframe, frame, object, embed) are dispatched in that frame, never in this window. If the document's last pointer boundary entered a child frame element, the deadline rebases the count to native's and publishes the cancel. Limit: a main-document down still in transit when that deadline passes, while the last boundary seen was a child frame, would be overtaken. Transitions sent within the grant handshake of a new document are counted from the grant, which is a documented limit of that boundary. An event envelope that escaping grows past its bound retires the source with `producer-overflow`; a stopped observer never stays discoverable.

## Managed mouse replay in the same document

A Desktop run with Mouse enabled has both this source and the managed mouse replay lane, and both drive the same document. Replayed input is not tagged:
- **Replayed events are delivered input.** The replay sink sends real CEF or DevTools input, so the document dispatches it as trusted and the source publishes it like any other mouse input. That includes the cleanup releases the replay guard suppresses for the app: the observer's listeners are installed first, so it sees them before the guard stops them.
- **Live mouse input is muted while replay owns the pointer.** The presenter drops it, so it is neither delivered nor observed.
- **Capture-loss ordering counts both.** Native counts every replayed press and release (both routes) with live ones, so the observer's count and native's agree. The replay lane's own capture-loss cleanup is not a window capture loss and publishes no `capture-lost` cancel.
- **Limit.** A DevTools-route replayed press is not ordered against live widget input; live input is muted during replay, so they do not overlap in practice.
- **Recording.** The shared capture/playback reservation keeps Record and playback from overlapping, so a recorder never captures replayed input as a take. Other consumers that observe during replay see replayed input as delivered input.

Source replacement/navigation retires old handles rather than transferring them. Focus/capture boundaries remain explicit; ordinary quiet/focus gaps are not a Pause or an invented explicit-resume mode. Only absolute surface input is supported. Lost source/clock/sequence validity and unsupported modes fail explicitly, without fabricated moves, releases or text.

Transient payload bounds: 64 data records / 1 MiB per native/renderer producer, 4 MiB broker aggregate payload, 8 handles, 32 producers, keyboard envelope 120 KiB, text 64 KiB, mouse envelope 16 KiB, digital state 256 items. Native metadata/terminal capacity is reserved outside movement backlog; data budget reserves room for it. No spill-to-disk or payload logging. Subscriber overflow reports accepted/missing sequence rather than silently skipping. Bootstrap secrets are private and cleared before native children start; public source epochs are different identities, never grants.

Clips may contain what was typed.

The native acceptance fixture is `delivered-input-tests.exe`, built by the host CMake project. Set `XRB_TEST_NATIVE_WORKSPACE` to a built host workspace (or `XRB_DELIVERED_INPUT_FIXTURE` to the executable) and an isolated `XRB_TEST_ROOT`, then run `node --test packages/control-panel/test/delivered-input-native.fixture.ts`. It uses production renderer/client/transport and the real authenticated broker, with a software-rendered windowless browser; its input commands exist only in the test executable. Mouse commands are synthetic window-message values passed through the production translator and client; IME commands call the production client composition methods directly, since composition strings need a real input context. No OS input injection or physical device is used. Pure broker fixtures supplement this test, never substitute for native delivery. Physical layouts/dead keys, IME candidate UI and actual OS clipboard shortcuts remain explicit acceptance limits; synthetic paste traces alone do not prove OS paste delivery.
