# Recorded input foundation

PR 179 delivers only the published foundation and common coordinator; no production replay target, Hands
adapter or recorder scheduler/transport integration is included in that foundation PR. The Hands follow-up
now registers the exact running standalone page after authenticated support acknowledgement; see
[Hands replay](hands.md#current-processing-recorded-input). The recorder's backend scheduler now consumes the selected component's sole bounded reader and orders
normalized hands/state records through this broker; the existing recorder strip now follows its acknowledged state without owning playback pacing. The permanent [revision-4 shared contract](recorded-input-contract.md)
preserves C1–C9 and future-adapter H1–H5 for capture and managed-app consumers. Former Hands/transport task
groups move to a new change/PR to be planned after PR 181 merges; no adapter work starts with this delivery.

`recordedInputV1` is the published normalized replay boundary, not a file reader or an OS macro API.
The capture foundation owns the v3 file format, writer and **single bounded reader** (PR 181).
That reader maps records/checkpoints into this boundary; playback must not read or reinterpret files itself.
The existing `rawHandPublicationsV1` remains a read-only hand-specific publication capability.
Contract revision 4 retains revision 3's coordination and adopts capture amendments R1–R3; capability version stays 1.
Max clip duration counts **active** capture time. Acknowledged target Pause freezes that clock and Resume rebases
the backend monotonic remaining-time deadline; no separate wall-duration cap is added. Control/transport/CPU
safety deadlines remain wall-time based; capture implements the Max clock, not the replay broker.

## Entries and support

- `@xr-build/plugin-api/recorded-input`: browser-bundle-safe data/types, codecs and validation. No Node imports,
  file access, testing controls, acquisition or target registration. The Node main entry re-exports this block.
- `@app/runtime/recorded-input`: the same normalized boundary for core adapters, including the shared
  `RecordedInputConsumerRequest`, `RecordedInputConsumerAck` and `RecordedInputConsumer` types. The panel
  retains compatibility type re-exports; there is no second consumer protocol.
- `@app/runtime/core`: core-only `ManagedRecordedInputConsumer` and kind-adapter boundary types.
- `@xr-build/control-panel/managed-recorded-input`: core-only `ManagedRecordedInputAuthority` and managed
  route/observation/permit types. Neither registration nor lifecycle authority is an extension capability.
- `@xr-build/plugin-api/testing` / `@app/runtime/testing`: `recordedInputConformanceV1` and
  `createRecordedInputConformanceHarness`; never import these into production apps/plugins.
- An extension's Node context has optional `capabilities.recordedInputV1`. Its browser contribution uses the
  existing owner-scoped extension requests/state, not the Node API root or another app's private ingress.

Schemas are not target support. The Hands, native mouse/keyboard/text, browser and controller adapters must
independently prove their actual consumer/cancellation semantics before registering any eligible target.
No device is started by importing these entries or discovering an empty target list.

The technical plugin ID/config/folder remains `hand-recorder`; its user-facing name is Input recorder.
Keep the existing single drawer, flat name/range rows and one transport; no per-track chooser is added.
All recorded tracks supported by the actual target are admitted automatically. Unsupported tracks remain
reported, while an unavailable/disabled **supported** track refuses the whole computed set.

## Normalized records, not another storage format

`RecordedInputTrack` declares source owner/ID/epoch, clock mapping/uncertainty, input stage, units and
kind/schema/mode. `RecordedInputEvent` declares per-track/global clip sequence, offset in milliseconds,
original timing provenance, origin and distinct typed data. Same-time events retain their clip sequence.
Do not confuse internal milliseconds with the existing metadata sidecar's seconds.

Later scheduler/transport integration (owned by the separate follow-up, not PR 179) imports `input-recording-reader` from the selected
recorder component, pointing to `embedded/plugins/hand-recorder/input-reader.mjs`. Its `openRecording(file)`
returns `{header,tracks,hash,stats,events,checkpoint,close}`; use its sole parser/index and close the reader lease.
No alternate parser or index belongs in playback.

A finalized `complete:false` v3 clip can play its verified supported prefix when that reader verifies
`integrity.endMs == durationMs`, every stored event strictly before the frontier, and an explicit integrity reason.
Adoption's optional normalized `integrity: {complete,endMs,reason}` is retained in state (including after release);
Out/events cannot exceed that frontier. Omitting it means a complete normalized fixture/legacy clip, never a
bypass of file verification. Unfinalized journals/partial directories are not clips and never reach adoption.
Core validates normalized metadata/frontiers; only the reader can prove file structure/hash/integrity.

`RecordedInputCodecs` validates owned deeply frozen copies. Default limits are independently bounded:
hand observations 2 MiB / at most 255 hands, mouse envelopes 8 KiB (unclamped normalized coordinates bounded to absolute 1,000,000, so captured motion can leave the surface), keyboard envelopes 64 KiB with text
limited to 16,384 UTF-16 units. Unknown fields, accessors/prototypes/cycles, invalid numbers/layout/state,
wrong schema and oversized records fail rather than truncating. Future kind codecs register independently.
These are transport budgets, not the capture writer's aggregate clip limits or proof of native fidelity.

The keyboard codec distinguishes key transitions from text/composition transactions. Transaction IDs are
positive increasing integers within a track timeline. `route: key` permits the key/default editing route;
`route: text` requires key defaults suppressed and a single explicit text commit. A native adapter must honor
that distinction; injecting both native characters and explicit text would type twice. The policy includes
app typing in editable/secure fields with no new consent or field exclusion. Use synthetic non-production
text in fixtures and keep real payloads/partials out of logs, telemetry, app packages and source exports.

## Consumer evidence and ordering

Adoption, consumption, reset and release acknowledgements are different roles. Each is bound to the exact
target/consumer/lease/timeline and operation. A profile ACK, socket receipt, CEF enqueue or rendered mesh does
not substitute for actual input consumption. There is one global unconsumed-event credit, not one per track;
a slow pointer/hand event cannot be overtaken by key-up. Controls/cancellation bypass data credit.

A declared next offset permits real idle gaps and empty tails to advance to Out. A missing due event freezes
shared position as Buffering, not a dropped event or catch-up burst. Digital idleness has no hand freshness
timeout. App-focus boundaries cancel affected digital state then leave an ordinary gap; they do not steal
focus or introduce a Pause-until-explicit-Resume mode.

Pause freezes replay time but neutralizes leased keys/buttons/modifiers/composition and logical pointer
capture. Seek reconstructs input state silently from the capture reader's checkpoint plus intervening
transitions, including keys held minutes earlier; it cannot retype old text or rewind application state.
Checkpoint-held controls require release/neutral then a later eligible press, not automatic restoration.
Actual sink cancellation may be observed by app code; this is not universal side-effect rollback.

Hand-only correction/filter/mesh, contact re-arming and the accepted one-second causal seek warm-up belong
to the hand adapter, not digital reconstruction. Exact comparisons play the selected In/Out range through.
Control/transport/CPU deadlines always use wall time, never a globally patched application clock.

## Core broker and consumer seam

Core imports `RecordedInputBroker` from `@xr-build/control-panel/recorded-input` and registers a current
`RecordedInputTarget` with a `RecordedInputConsumer`. Registration is deliberately absent from the extension
facade. The panel exposes a passive `recordedInputV1` capability even with zero registered targets. No Hands
or native app adapter is registered by the foundation alone; Play remains unavailable until those land.

The consumer receives bounded immutable `RecordedInputConsumerRequest` values with role `adopt`, `consume`
or `control`, exact target/consumer/lease/timeline, sequence, admitted track IDs and an AbortSignal. It must
atomically gate/reset its actual sink before adoption ACK and apply each input before consumption ACK.
Consumption ACK echoes track ID plus clip/track sequence. Controls run outside the pose slot, and a delayed
request must honor cancellation/current generation before touching the sink. Role/epoch/sequence mismatch
fails the lease. A held key or text commit already applied cannot be undone by later cancellation.

On Pause, the broker serializes with already applying consumption before asking for digital cancellation;
Stop/seek/retirement revoke old work. Reset starts a fresh timeline and bounded reconstruction allowance.
`state()` exposes applied `commandId`, consumed sequence and per-track status for lost-response reconciliation;
never blindly resend a command from a retired timeline. Both consumer and timeline epochs are mandatory at
runtime for every non-release command and data send; lease-state lookup and release remain epoch-independent.
Repeated target Pause descriptors coalesce to the latest flag while adoption/reset/control awaits its ACK;
completion reconciles that flag without issuing competing controls or releasing a healthy clip.
Exact duplicate last-consumed sends return their
receipt once. Unknown gaps carry a normalized `type: gap`, through-sequence and bounded reason. Adapters
return `trackState`/`trackStates` when state is unknown/disarmed rather than claiming ready.

Release ACK must say `resynced: true` only after real kind-specific live-state barriers pass; otherwise it stays
`awaiting-live-resync`, retaining ownership. The core consumer later calls `acknowledgeLiveResync` with the
exact target/consumer/lease/**timeline**. Failed cleanup remains failed/busy, not false realtime. Registration
retirement immediately removes the target and revokes work, but still requires the old consumer's applied
release receipt before freeing activity. Only that release role can ACK after registration retirement; late
adoption/consumption receipts cannot. An unreachable sink retains failed/busy cleanup rather than claiming live.
After retirement, the core-only registration handle's `whenCleanupComplete()` waits through the intermediate
`awaiting-live-resync` receipt. It resolves true only after verified activity/ownership cleanup, or false on genuine
cleanup failure or broker shutdown with ownership still held. Pending resync is not permanent failure.

`RecordedInputClock` and `RecordedDigitalState` are also available from the browser-safe replay entry (core
entry `@app/runtime/recorded-input-source`). The digital helper returns typed effects/cancellation intent;
the real consumer must apply/ACK these, not mistake helper state for CEF or DOM success. Checkpoint restoration
and silent history never emit input actions; pointers have a logical capture table, not physical OS capture.
Silent composition start/update and key transactions remain disarmed across seek, so a later commit cannot
insert historical text. Mouse-only modifier snapshots reconstruct held state as blocked and re-arm only after
recorded neutral then fresh evidence; a pointer snapshot cannot clear a keyboard-owned held-modifier barrier.
Transaction-route conflicts, unknown state and unbounded held/transaction history fail safely.

## Hand processing and ordered state seams

`RecordedHandSource` is available through the browser-safe replay entry and
`@app/runtime/recorded-hand-source`. It operates on an existing `HandFrameIngress`; it does not register a
target, open a reader/device or replace the current profile/correction. `reset(position,timeline)` binds only
that ingress's input clock. `consume(event,track,silent)` preserves raw clocks while mapping capture time;
`reconstructionComplete()` and `sample(position)` use its local input base. `release()` restores the prior
live clock and clears input. Correction CPU and mesh transport/dispatch budgets keep their separate wall clocks.

Silent reconstruction admits only the accepted causal one-second hand prefix, bounded to 2,000 observations
and five wall seconds. It suppresses historical application callbacks while retaining SDK identity retirement;
preview never supplies contact re-arm evidence. `visibleCapture` identifies later visible publications, not
renders. An interactor explicitly reset with `resetRecordedInput()` consumes that evidence through the optional
capture argument to `update`; missing/repeated/hidden evidence cannot re-arm volume, pinch/grab or poke.
Ordinary interaction without that discontinuity flag retains its original behavior.

A track requiring metadata declares `stateRecords: 1`; the actual core target must negotiate the same flag
before adoption. Bounded `type: state` checkpoint/focus/cancel/clock-segment records use the same global
sequence/credit/ACK frontier as observations. Checkpoints do not fabricate poses/gaps; cancellation and clock
boundaries reset owned state without generating physical actions. Boundary origin is allowed only for state;
cleanup origin is allowed only for state cancellation. Explicit boundary gaps additionally require the negotiated state flag. Ordinary derived/replay/cleanup observations remain
refused. Normalized track provenance can retain a distinct track epoch, session/provider version, capture
fidelity, initial state and bounded original clock mappings. Segmented/unknown mappings retain a null single
offset instead of invented timing. The sole-reader backend bridge preserves these fields; a descriptor/event
outside normalized bounds refuses before adoption, including a supported kind without a lossless normalizer.
The existing recorder strip uses that backend rather than a renderer-owned clock; the runtime seam
alone registers no production target. Only the authenticated, currently running standalone Hands consumer does.

## Managed authority and atomic adoption (slices A/B)

These are integration seams, **not an active managed playback feature**. Core-managed native runs now connect
actual CEF documents to the common broker/consumer through an ordered lane. Both managed-native production
kind registries remain empty: native hand, mouse, physical keyboard and text implementations belong to later
managed-app slices. Transport/codecs, page declarations and synthetic sinks prove none of their input fidelity.
Revision 4 remains pinned; slice B adds no reader, scheduler, track chooser, consent gate, editable-field
suppression or recorder UI. The standalone Hands consumer and reader-backed scheduler described above are
separate from these managed-native kind implementations.

Core creates one `ManagedRecordedInputAuthority` per managed run, supplying its opaque run epoch, owning native
browser and exact root/approved-child routes plus resolved enabled-kind snapshots. `observeDocument` accepts
trusted native lifecycle observations only, never HTTP/page/plugin payloads. Its returned permit is an in-process
object-identity capability, not a serializable descriptor. `registerConsumer` requires that exact current permit
and adapter declarations from the authenticated consumer. Enabled flags are overwritten from core launch policy.
A child/navigation/reconnect gets a fresh consumer epoch, never the old lease. Unknown routes remove eligibility;
foreign browser/subframe callbacks cannot revoke the owner. Cleanup failure quarantines this authority and keeps
activity reserved; it cannot be bypassed by registering a new document. Normal pending live resync instead keeps
replacement registration waiting until the old consumer and broker acknowledge cleanup. Only the then-current
permit may register afterward; the retired lease never transfers.

`native/host/src/recorded_input_authority.h` checks actual browser/main-frame/current-URL/run/generation tuples
and a private per-context nonce. Its constructor requires the native lane's fresh cryptographic nonce factory;
generation counters alone cannot authorize an old context. Tokens never belong in URLs, descriptors or logs.
The optional authority receives actual CEF browser/main-frame/context lifecycle through `HostClient` and
`recorded_input_bridge`. Only the owned core launch bootstrap creates it, not host flags, mesh admission or URL
claims. Core approves each exact observed root/child/return URL using its captured root and catalog/input policy;
only the immutable root plus one current approved route is retained. A retired context keeps only exact cleanup
and live-resync return authority. Actual context/peer loss fails pending cleanup without freeing unknown activity.
Renderer-view destruction identified only by browser number cannot revoke a replacement V8 context.

`ManagedRecordedInputConsumer` has no default sinks. Each registered `ManagedInputKindAdapter` declares only
implemented schema/modes and supplies pure synchronous preflight, synchronous gate acquisition, applied adoption,
consume, control and release methods. Before changing any source gate, the consumer validates every admitted
descriptor and preflight. It gates the entire selected set in one serialized turn before awaiting any reset,
acquiring each kind once even if several tracks use it. A native binding must fence its complete native kind set
at that boundary, not treat queued IPC as gate acquisition. It ACKs only after all selected resets finish. Failure cancels/releases
every tentative kind, including the partly failed acquire, and retains ownership when cleanup is unverified.
Only selected adapters are touched; unrelated live kinds/acquisition/control planes remain unchanged.

Operations serialize without render ticks, with one operation plus one reserved reset/release slot, not a clip
queue. Sinks must honor `boundary.signal` and call `boundary.assertCurrent()` immediately before side effects,
including after asynchronous waits. Controls revoke previous boundary generations, including already-completed
operation callbacks. A cancellation-ignorant hung sink can exhaust the broker's five-second cleanup deadline;
it cannot manufacture success or release activity. The consumer supplies no clock, scheduler, file or retries.

Applied receipts preserve the broker's role/identity/sequence/ordered-track-set contract. A false release resync
result leaves the lease awaiting live resync. Only after each actual kind's live-state barrier passes may core call
the consumer's `acknowledgeLiveResync(identity, kind)`; once all kinds confirm, the native binding forwards the
matching acknowledgement to the broker. Neither callback is a promise that generic helper state proves native
key/button/composition/capture cleanup. Kind-specific reconstruction, cancellation and native default-action
conformance remain adapter obligations; seek does not rewind application state.

Focused software checks: `node --test packages/control-panel/test/managed-recorded-input.test.ts packages/control-panel/test/recorded-input.test.ts`. The pure native policy executable is
`recorded-input-authority-tests` (also included in `host-tests`); it starts no CEF page or hardware.

## Ordered native binding (slice B)

`HostRunner` gives only its owned native child a fresh `APP_RECORDED_INPUT` bootstrap. Ambient copies are stripped
from native/dev launches; the host clears its environment before CEF/provider children start. Neither bootstrap
credentials nor private context nonces enter page globals, clips, descriptors or routine logs. Endpoint markers
are not trusted peers: SHA-256 HMAC authenticates both directions with distinct run/role prefixes and monotonic
counters. A spoofed endpoint never receives the key. Disconnects do not reconnect or transfer a lease.

The browser boundary assigns the run-wide document observation generation only after verifying the actual
current CEF main frame. Renderer-local context serials can restart across processes; they and the private nonce
fence exact context messages/releases, not ordering across renderers. Approved cross-site children and return
documents receive fresh observations and consumer incarnations, never transferred leases.

The separate `/recorded-input` session reuses socket framing/authentication, not pose coalescing. It has one
global data transaction and one reserved control transaction. Each event envelope is bounded by the common
2 MiB event budget plus 128 KiB metadata; control retains the common 1 MiB whole-checkpoint-set budget plus
32 KiB metadata. Replies are at most 32 KiB, with 16 FIFO outputs, eight bounded UI dispatches and two native
context records. Renderer output has bounded operation/metadata slots too. Overflow or invalid authentication
retires the lane rather than overwriting a selected event or returning false credit. Socket dequeue ACKs are
transport flow control only, never adoption, consumption or cleanup.

`connectNativeRecordedInput` binds the actual `ManagedRecordedInputConsumer` outside rendering. It forwards
shared normalized requests unchanged, cancels old operation signals and emits exact role-separated results only
after application. At most two active and two cancelled-but-unsettled calls are retained; an unresponsive sink
cannot grow a clip queue. Retirement, disposal and protocol/transport loss synchronously close the consumer's
shared data-lifetime fence, including callbacks whose operations already completed. No completed-controller
history is retained. Only exact owned release/rollback and live-resync cleanup can outlive that fence.
Core alone owns pacing, the replay clock, activity and five-second wall deadlines.
Original timing/mapping/provenance remains intact; later adapters must prove their actual clock/sink mapping.

Native kind/schema/mode declarations come from compiled native backends and intersect actual SDK adapters.
Both production registries are empty today. A codec, host connection, copied launch context or page-supplied
support list cannot advertise an unimplemented mode. Kind implementations must still prove native gates,
postprocessing, default actions, cancellation and fresh-live resync before registering their modes.

The explicit `recorded-input-cef.fixture.ts` lane executes real CEF context binding and the actual shared
serialized consumer with synthetic sinks: mixed ordering, zero-render controls, cancellation under backpressure,
wrong-role replies, foreign-frame refusal, retired cleanup/resync, same-site and cross-site child/return handoff,
stale consumer refusal and peer-loss quarantine.
It does not certify hand contact, mouse/key native default actions or text fidelity. Run it against a freshly
built `recorded-input-cef-tests.exe` with `XRB_TEST_RECORDED_INPUT_HOST` naming its directory. Native CI runs this
fixture through the existing isolated-desktop runner and immutable runtime discovery.

## Managed mouse replay

This section describes the mouse slice (OpenSpec change `managed-native-mouse-replay`).

**Registration and negotiation.** Production `app-host` declares exactly one compiled mode:
`mouse`/`app-mouse-v1`/`default`. It is available only on a mono page with Mouse selected; otherwise the reason is
`mouse-disabled` or `stereo-view`. Keyboard and hands managed-native registries stay empty. The runtime registers
`createNativeMouseAdapter` when it is constructed. The adapter reports `mouse-unbound` until `bindMouse()` has bound
the app's input surface, and support is refreshed on bind and unbind. Native and runtime declarations intersect, and
the core launch policy alone decides `enabled`. A disabled Mouse therefore refuses as `kind-disabled`; it is never
silently omitted. State records are negotiated explicitly. A runtime whose every adapter implements ordered
state/gap records sends `stateRecords: 1`, native code forwards only that exact value, and the core puts it in the
target descriptor. The consumer then applies the broker's whitelist: source observations, boundary state and gap
records, and cleanup `cancel`. Derived, replay and cleanup observations are refused.

**Delivery boundary.** The recorder drawer still selects only standalone Hands targets (`server.mjs` is unchanged),
so a managed app is not yet chosen from the drawer. That hookup and mixed-kind transport are later slices. The
real-CEF fixture plays synthetic v3 clips through the selected sole reader, the existing backend scheduler, the real
broker and the actual native mouse sink. It does this by presenting the managed target through the capability it gives
the plugin (fixture injection, not product selection). The backend retries the broker's pre-application
`source-unavailable` refusal while a target control owns the slot, for example while its Pause ACK is in flight. It
retries within the same five-second deadline and never skips or duplicates a record.

**Storage-to-transport convention.** A v3 mouse track is admitted only for a target supporting
`mouse`/`app-mouse-v1`/`mode: default` with `stateRecords: 1`, capture stage `accepted-app-input`, fidelity
`app-delivered` and a declared event budget of at most the 8-KiB mouse codec envelope. The recorder normalizer maps:

| Storage | Normalized `RecordedMouse` |
| --- | --- |
| `type` move/down/up/wheel/lost-capture | `action` (focus/blur/cancel come from ordered state records) |
| integer `modifiers` bits 1/2/4/8/16 | `shift`/`ctrl`/`alt`/`meta`/`capsLock`; `numLock` is always false, never fabricated |
| `viewport.width/height/scale` | `width`/`height`/`scale` (provenance only; replay maps to the current view) |
| `viewport.generation` | `mapping: app-surface/<generation>` |
| `wheel.x/y/z/unit` (wheel only) | `wheelX`/`wheelY`/`wheelZ`/`wheelUnit`; zero/`pixel` for other actions |
| — | `captureGeneration: 0` |

Known mouse checkpoints use held labels `button:0` … `button:4` (browser `buttons` bits `[1,4,2,8,16]`), the integer
modifier bits above, `focus`, a logical `capture` token (only with a held button) and `composition: null`. Unknown
labels, key labels or composition refuse. `focus: null` means unknown state. This is the replay bridge's declared
convention; it is not a claim that the capture producer already writes it.

**Refused before any gate.** Whole-clip preflight (the backend normalizes every admitted event before adoption)
refuses `line`/`page` wheel units, nonzero wheel Z, a pointer other than `pointerId: 1`, a down/up whose `buttons`
snapshot contradicts the transition, cleanup/derived/replay action origins, more than one admitted mouse track and
a mix of supported kinds (no mixed transport yet). Disabled or unavailable support is a refusal, never an omitted track.

**Reconstruction.** Hands keeps its one-second/2,000-observation warm-up. Mouse adoption and seek/range take the
latest reader checkpoint **strictly before** the position (the immediately preceding double, because the reader's
lookup is inclusive; the initial state at 0 or when none exists) and silently replay every record from that
checkpoint's offset, including its whole equal-offset group, up to but excluding the position. A checkpoint at the
position belongs to ordinary playback. The allowance is 65,536 records and five wall seconds; over it, playback fails
and releases instead of approximating or truncating history.

**Pure digital rules** (`@app/runtime/core` `RecordedMouseState`, `recordedMouseMap`, `recordedMouseRefusal`):
normalized whole-surface `x/y` map to the current CSS size, then device scale once with rounding; out-of-surface
points are not clamped; zero/missing/stereo surfaces refuse. Held checkpoint buttons/modifiers are blocked history,
never restored downs or capture. A neutral or partial `buttons` snapshot re-arms the buttons it no longer holds; only
a later fresh down presses. Unknown state stays disarmed until a neutral event (which itself is not replayed). Gaps,
blur and cancel records neutralize and continue as ordinary time.

**Native delivery** (`native/host/src/recorded_mouse.{h,cpp}`, `recorded_input_bridge.cpp`). The browser process
gates live mouse synchronously when it forwards an adoption naming a mouse track, before the renderer sees it. Each
recorded pointer is bound to its exact pending consume operation; the page-side adapter (`createNativeMouseAdapter`)
asks native code to dispatch it over one data slot plus one reserved cancellation slot. Native code first arms a
private guard installed before any app script, then sends real CEF input: `SendMouseMoveEvent`,
`SendMouseClickEvent` (left/middle/right), `SendMouseWheelEvent`, `SendCaptureLostEvent`, and the CEF DevTools
`Input.dispatchMouseEvent`. DevTools carries every event of a transition involving back/forward (its `buttons` holds
all five bits, so moves and chords keep them held) and every fractional pixel wheel delta, which is never rounded.
Its `modifiers` field has no CapsLock bit, so an event that would take this route with CapsLock set is refused as
`unrepresentable-modifiers` in whole-clip preflight, in `recordedMouseRefusal` and in the native policy, instead of
silently dropping CapsLock. CEF-route events keep CapsLock.
It never synthesizes DOM events and never injects OS input. Success is
reported only after the guard has seen the expected trusted events and a following task has run, so the consumer's
applied receipt cannot come before the document's dispatch. A page reply that arrives before then fails the native
session. Mapping uses the current view size (`round(x * width)`, device scale 1 in this windowless host).

**Cancellation without activation.** Pause, seek/range, Stop/release, gaps, blur/cancel records, app focus or capture
loss (`WM_KILLFOCUS`/`WM_CAPTURECHANGED` on the host's own window) and retirement send native ups for every replayed
held button, then capture loss. The guard stops `pointerup`, `mouseup`, `click`, `auxclick`, `dblclick`,
`contextmenu`, `drop` and `dragend` before app listeners and cancels their defaults. It also stops the chorded
`pointermove`/`mousemove` that releasing one of several held buttons produces: live mouse is gated while a
cancellation is armed, so such a move is a cleanup artifact. It then dispatches one
source-tagged `pointercancel` on the original target, so the SDK interactor ends the gesture as `lost` and
component-pointer drops the press. A later fresh down/up activates normally.

A live press the app already received when replay is adopted gets the same native cancellation. The adoption is
forwarded to the page only after the guard confirms it; if it cannot be confirmed, the adoption is refused with
`cleanup-unverified`. A takeover has its own five-second native deadline bound to its token: if the guard does not
confirm in time, or the core cancels the adoption operation, the takeover is abandoned. The guard is disarmed for
that token, the gate is released for later adoptions, and live input returns only after neutral evidence; late
receipts are ignored. The app may then still hold the live press it received, because its cleanup was never
verified. If the core lane is lost while replay holds a button, native code runs the same bounded
cancellation on the surviving document, armed before the document learns it is retired, then ends ownership so
live input returns (after neutral evidence if a live button is held). Live input stays muted only when that
cleanup cannot be verified.

**Live fencing.** While replay owns the pointer, presenter mouse input is never delivered to CEF. Native code still
tracks it, scoped to the app window. If a live button went down during the lease, release answers
`resynced: false` and the target waits until a live up supplies neutral evidence. The adapter then acknowledges the
resync. No OS hooks, no polling of modifiers or buttons, and no focus activation.

**Coverage and limits.** The real-CEF fixture covers coordinates, all five buttons, modifiers, wheel with default
scrolling and fractional deltas, back/forward chords, prevented downs, same-point moves (no-op unless modifiers
change), a live press held at adoption, core-lane loss during a hold, Pause/seek/Stop/focus loss during holds, live fencing and
resync, and a page-forged early receipt. Moves with nothing held that leave the surface are not delivered: there is
no off-surface hover. A move is a no-op only when its point, modifiers and buttons are all unchanged. Wheel `line`/`page` units and nonzero Z are
refused before adoption. Chromium drops input sent before a document's first contentful paint. Such an event never
reaches the guard, so its consume times out and the lease fails closed rather than counting undelivered input.

## Managed keyboard replay

This section describes the keyboard slice (OpenSpec change `managed-native-keyboard-replay`). Typing is replayed as
typing: the recorded committed text, never a guess from the key. There is no field filtering. Replay never reads or
writes the OS clipboard.

**Storage-to-transport convention.** A v3 keyboard track is admitted only for a target supporting
`keyboard`/`app-keyboard-v1`/`mode: default` with `stateRecords: 1`, capture stage `accepted-app-input`, fidelity
`app-delivered` and a declared event budget of at most the 64-KiB keyboard codec envelope. Exactly one keyboard track
can be admitted, because there is one Desktop keyboard. A clip with both a supported mouse and a supported keyboard
track refuses as mixed until the mixed-transport slice. The recorder normalizer maps one record at a time, statelessly:

| Storage | Normalized `RecordedKeyboard` |
| --- | --- |
| key `type` down/up, `code`, `key`, `location`, `repeat` | `type: 'key'`, `action`, same fields; `transactionId: null`, `route: 'key'` |
| integer `modifiers` bits 1/2/4/8/16 | `shift`/`ctrl`/`alt`/`meta`/`capsLock`; `numLock` is always false, never fabricated |
| key `layout` | not transported: provenance in the immutable file; the native receipt check is the layout guard |
| text `transactionSequence` | `transactionId` (positive, increasing, the same for every record of the transaction) |
| text `route` `native-default` / `committed-edit` | `route` `key` / `text` |
| text `phase` | `intent` → `start` (`update` in the composition family); `composition` → `start` for `compositionstart`, else `update`; `character` → `update`; `commit`/`cancel` unchanged |
| composition family (`inputType` starting with `composition`, `insertCompositionText`, `deleteCompositionText`, or `isComposing`) | `compositionId: 'ime-<transactionSequence>'`, otherwise `null` |
| checkpoint, focus, cancel, gap, clock-segment | ordered state records, as for mouse |

Known keyboard checkpoints use held labels `key:<code>` (at most 256, admitted codes only), the modifier bits above,
`focus` (`null` means unknown state), `capture: null` and `composition` as the provisional text or `null`. Unknown
labels or a capture refuse. This is the replay bridge's declared convention; it is not a claim about the capture producer.

**Admitted codes.** The US physical codes the native sink maps to a scan code and virtual key: `KeyA`–`KeyZ`,
`Digit0`–`Digit9`, `F1`–`F24`, `Minus`, `Equal`, `BracketLeft`, `BracketRight`, `Backslash`, `Semicolon`, `Quote`,
`Backquote`, `Comma`, `Period`, `Slash`, `IntlBackslash`, `Backspace`, `Tab`, `Enter`, `Escape`, `Space`, `Insert`,
`Delete`, `Home`, `End`, `PageUp`, `PageDown`, the four arrows, left/right Shift, Control, Alt and Meta, `CapsLock`,
`ContextMenu`, `Numpad0`–`Numpad9`, `NumpadAdd`, `NumpadSubtract`, `NumpadMultiply`, `NumpadDivide`, `NumpadDecimal`
and `NumpadEnter`. The normalizer's `KEYBOARD_CODES` and the runtime's `RECORDED_KEYBOARD_CODES` are pinned equal by a test.

**Exactly one delivery route per text transaction** (`@app/runtime/core` `RecordedKeyboardState`,
`recordedKeyboardTextRoute`). Every record not in this table is evidence-only: it is acknowledged with
`dispatched: 0` and nothing is sent natively.

| Record | Native delivery |
| --- | --- |
| key down/up passed by the digital state | `RAWKEYDOWN` / `KEYUP` |
| `route: key`, `start`, not composing, `insertText` | one `CHAR` per UTF-16 unit of the recorded text |
| `route: key`, `start`, `insertParagraph`/`insertLineBreak` | one `CHAR` `'\r'` with the current effective modifiers |
| composition `update` from `compositionupdate` | `ImeSetComposition(text)` |
| composition `commit` from `compositionend` | `ImeCommitText(text)` |
| composition `cancel` while replay has a composition open | `ImeCancelComposition()` |
| `route: text`, plain `insertText` (for example an emoji panel) | `ImeCommitText(text)`, once, at the first record |

Other `route: key` edits (`delete*`, `history*`, `format*`) come from the replayed keydown's own native default. A
transaction delivers only when its start was delivered in the current timeline generation (a delivered keydown that
carries its `transactionId` also starts it); its text is sent once, so a duplicate record never types again. In the
composition family only `compositionstart` starts a transaction, and a record of an older transaction is evidence. A `CHAR`
needs the latest keydown of the generation to have been delivered. When the guard reports that keydown as
default-prevented, the `CHAR` is planned empty and reported as suppressed, as Chromium drops it.

**Refused before any gate.** Whole-clip preflight (normalizer, `recordedKeyboardRefusal`, and the native policy)
refuses paste, drop, replacement and other keyless edits (`route: text` other than composition or plain
`insertText`); clipboard shortcuts (Ctrl or Meta with `KeyC`/`KeyV`/`KeyX`, Shift+Insert, Ctrl+Insert, Shift+Delete;
Ctrl+Alt is AltGr typing, never a clipboard shortcut); a keyless commit with empty text; a lone surrogate in any text record;
codes outside the admitted list (including `NumLock`); `CHAR` text that is empty, longer than 32 UTF-16 units, a
control character or a lone surrogate; NumLock modifiers; more than one keyboard track; and a mixed supported kind.

**Reconstruction.** Keyboard uses the same digital branch as mouse: the latest checkpoint strictly before the
position, then every later record silently, including the checkpoint's whole equal-offset group, within 65,536
records and five wall seconds. Silent history blocks held keys and modifiers and every transaction it sees, and sends
no key, character or IME call. A historically open composition therefore never commits: a restored checkpoint whose
`composition` is non-null blocks its later records until it closes, whatever the first live record is. Unknown state stays disarmed
until a known checkpoint arrives. Recorded blur, cancel and gap records neutralize and block open transactions.

**Pure evidence only.** `packages/runtime/test/recorded-keyboard-source.test.ts` binds the published `keyboard`
conformance subset (`seek-minute-long-hold`, `typing-once-including-editable-secure-fixture`) and the common
`idle-and-focus-gap` case to `RecordedKeyboardState`. The owner test `keyboard-playback.test.mjs` covers the storage
projection and reconstruction windows. These results prove the model's decisions only: they are not native
delivery, typing into a field or activation evidence.

## Shared capture/playback reservation

`context.capabilities.inputActivityV1.available()` is a passive, fail-closed availability hint: it reads the same canonical-home reservation/lock and creates nothing. It is not ownership proof; explicit commands must still reserve atomically.

The capture owner uses `context.capabilities.inputActivityV1.reserveCapture()` on explicit Record and retains
its returned release handle until writer finalization/cleanup is verified. The broker uses that same
`InputActivityRegistry` for playback. This is separate from the capture owner's durable file/writer lease
and does not implement a file format or reader. Core passes a resolved integration home; on explicit activity
it must already exist (the writer may prepare it on Record, never on discovery).

An exclusive `.xrb/input-activity.lock` reserves the canonical home across processes, with no input payload
inside it. Abort prevents new commands but does not free the reservation before cleanup. Release checks the
owned file identity/nonce and rejects linked/replaced locks. Crash residues or unverifiable cleanup fail
closed; there is no PID/age takeover. An operator must verify the old owner ended before removing a stale
reservation, rather than assuming a heartbeat or a reused PID proves safety. No reservation file is created
by import or passive discovery. Capture and playback must use this shared capability, not independent
in-memory activity flags.

## Shared conformance

The immutable fixture bundle has common, keyboard, mouse and hands subsets, including the retained
`contact-rearm-after-discontinuity` oracle. A harness driver dispatches through the **actual** adapter seam,
drives consumer work and snapshots observable state. Advancing its test wall clock alone neither consumes
input nor fabricates an ACK. A failing expected trace fails the test, not the oracle. Inert consumers prove
foundation mechanics only; actual hand contact/CEF/default-text coverage remains with the target adapters.
