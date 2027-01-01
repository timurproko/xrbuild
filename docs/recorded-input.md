# Recorded input foundation

PR 179 supplied the published foundation/common coordinator; independently delivered adapters now bind
standalone [Hands](hands.md#current-processing-recorded-input) and authorized managed apps. The recorder backend
consumes the selected component's sole bounded reader and replays supported mouse and hands tracks together
through one broker clock/credit and the existing transport. It resolves the unique running managed app or
standalone Hands target, refusing ambiguity without a new chooser. The permanent
[revision-6 shared contract](recorded-input-contract.md) preserves C1–C9 and H1–H5; keyboard/text remains deferred.

`recordedInputV1` is the published normalized replay boundary, not a file reader or an OS macro API.
The capture foundation owns the file formats, writer and **single bounded reader** (PR 181).
New recordings are saved as `.xrtake` binary takes (container version 4): a JSON head, deflate chunks of 200 ms (five to a
one-second seek group, fewer events when a block holds more than 8,192 events or 1 MiB) with checksums, and at the end an index
and a seal.
Positions are float32, a minute of two Headset hands is about 2 MB and each finished chunk is synced as it is written, so a
killed capture keeps every complete chunk, which at the coordinator's cadence is all but about the last second, and
needs no `.partial` folder. A file with its footer (index and seal) is finished and is refused
if anything in it is damaged; one without it is read up to its last intact chunk and lasts as far as the clock was known to run (a short frame at each checkpoint). A saved take is shown only while its file has the digest it was saved with. The reader shows the same v3-shaped
header for it. Saved JSON v3 and v2 takes stay readable by the same reader, and native `.hands` recordings stay replayable
through their own native path; none is converted.
That reader maps records/checkpoints into this boundary; playback must not read or reinterpret files itself.
The existing `rawHandPublicationsV1` remains a read-only hand-specific publication capability.
Contract revision 6 retains prior capture amendments and fail-open cleanup, adding complete mixed-kind source
frontiers and negotiated independent kind-result receipts; capability version stays 1.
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

The technical plugin ID/config/folder remains `hand-recorder`; its user-facing name is Recorder.
Keep the existing single drawer, flat name/range rows and one transport; no per-track chooser is added.
All recorded tracks supported by the actual target are admitted automatically. Unsupported tracks remain
reported, while an unavailable/disabled **supported** track refuses the whole computed set.

## Normalized records, not another storage format

`RecordedInputTrack` declares source owner/ID/epoch, clock mapping/uncertainty, input stage, units and
kind/schema/mode. `RecordedInputEvent` declares per-track/global clip sequence, offset in milliseconds,
original timing provenance, origin and distinct typed data. Same-time events retain their clip sequence.
Do not confuse internal milliseconds with the existing metadata sidecar's seconds.

`RecordedInputCodecs.event(value, track)` is the owned-copy contract: it copies and freezes the input under the codec's bound before
judging it, and is what delivery hands to a consumer. `RecordedInputCodecs.check(value, track)` makes the same judgement and
counts the same nodes, depth, key and string bytes in place, returning nothing. It is only for a value already parsed from a
verified file (plain data, no getters or prototypes), where the verdict is all a caller keeps, as Play's preflight does; never
hand it an object a plugin built. Each change to one counting rule belongs to both.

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
`awaiting-live-resync`, retaining the replay-admission reservation. The core consumer later calls `acknowledgeLiveResync` with the
exact target/consumer/lease/**timeline**. Failed cleanup remains failed/busy, not false realtime. Registration
retirement immediately removes the target and revokes work, but still requires the old consumer's applied
release receipt before freeing activity. Only that release role can ACK after registration retirement; late
adoption/consumption receipts cannot. An unreachable sink retains failed/busy replay admission rather than claiming verified neutralization. For managed native kinds, the independent lane terminal invariant still ends replay ownership and live muting by the original five-second deadline; failed admission never authorizes continued live-input suppression.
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

### Mixed source timing metadata

Mixed targets require both `inputFrontiers: 1` and confirmed `kindResults: 1`. With negotiated frontiers, sources can include complete `firstInputOffsets` on adoption/seek/range and
`nextInputOffsets` on ordinary sends. Keys are admitted kinds, values are next unconsumed offsets and empty/exhausted
kinds are omitted. The map's minimum must equal the global first/next offset; only the consumed kind's successor
may change. Wrong-kind, backward, out-of-range or inconsistent metadata refuses without fabricated consumption.
Silent reconstruction retains the visible frontier map. Single-kind sources omitting these fields keep their
existing derived frontier, and non-negotiating consumers keep their old request shape. Sampled hand time also
clamps to the earliest due event of any admitted kind: missing mouse data cannot let hands run ahead. After another
kind actually applies an event, the serialized consumer updates sampled-kind clock boundaries without feeding
that event into the hand observation pipeline or granting independent credit.

The sole reader's additive `frontiers()` returns an immutable timing-only snapshot for its current yielded record
and other pending track heads, cleared at iterator end/return. Snapshot it before the next iterator step; it contains
no payloads and permits no concurrent iterator. Registered replay policies own normalization, track limits and
checkpoint/history budgets; the scheduler uses those policies rather than fixed kind names.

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
The recorder's header playback controls use that backend rather than a renderer-owned clock; the runtime seam
alone registers no production target. Only the authenticated, currently running standalone Hands consumer does.

Core consumers can report bounded per-kind applied progress while a shared control is pending. `kindResults`
records pending, applied, awaiting-live-resync or cleanup-unverified facts; `failedKinds` retains which kinds failed
even if later cleanup succeeds. This is not event credit. Managed controls and releases start every admitted kind
without waiting for another kind's receipt; aggregate success still requires all applied results. An admitted-kind
failure fails the whole playback and promptly requests all-kind cleanup, never continuing an incomplete clip.

## Managed authority and atomic adoption (slices A/B)

Core-managed native runs connect actual CEF documents to the common broker/consumer through an ordered lane.
The original authority/transport slices registered no production kinds. Subsequent mouse and hands slices now
register the implemented native/runtime modes described below; keyboard/text remain deferred. Schemas or page
support declarations alone never prove input fidelity. Revision 6 adds no alternate reader, track chooser,
consent gate, editable-field suppression or recorder UI. Standalone Hands retains its existing protocol/clock.

Core creates one `ManagedRecordedInputAuthority` per managed run, supplying its opaque run epoch, owning native
browser and exact root/approved-child routes plus resolved enabled-kind snapshots. `observeDocument` accepts
trusted native lifecycle observations only, never HTTP/page/plugin payloads. Its returned permit is an in-process
object-identity capability, not a serializable descriptor. `registerConsumer` requires that exact current permit
and adapter declarations from the authenticated consumer. Enabled flags are overwritten from core launch policy.
A child/navigation/reconnect gets a fresh consumer epoch, never the old lease. Unknown routes remove eligibility;
foreign browser/subframe callbacks cannot revoke the owner. Cleanup failure can keep replay authority/activity
reserved; this is a replay-admission quarantine, never permission to mute the owner's live input after unverified
native cleanup ends. A new registration cannot bypass the replay reservation. Normal pending live resync instead keeps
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
Production now implements mouse and hands only, subject to the per-kind policy below. A codec, host connection,
copied launch context or page-supplied support list cannot advertise an unimplemented mode. Kind implementations must still prove native gates,
postprocessing, default actions, cancellation and fresh-live resync before registering their modes.

The explicit `recorded-input-cef.fixture.ts` lane executes real CEF context binding and the actual shared
serialized consumer with synthetic sinks: mixed ordering, zero-render controls, cancellation under backpressure,
wrong-role replies, foreign-frame refusal, retired cleanup/resync, same-site and cross-site child/return handoff,
stale consumer refusal and peer-loss replay-admission quarantine (never continued live-mouse muting after an unverified cleanup end).
It does not certify hand contact, mouse/key native default actions or text fidelity. Run it against a freshly
built `recorded-input-cef-tests.exe` with `XRB_TEST_RECORDED_INPUT_HOST` naming its directory. Native CI runs this
fixture through the existing isolated-desktop runner and immutable runtime discovery.

## Managed mouse replay

This section describes the mouse slice (OpenSpec change `managed-native-mouse-replay`).

**Registration and negotiation.** Production `app-host` declares exactly one compiled mode:
`mouse`/`app-mouse-v1`/`default`. It is available only on a mono page with Mouse selected; otherwise the reason is
`mouse-disabled` or `stereo-view`. Keyboard/text managed-native registries stay empty; hands is registered separately as described below. The runtime registers
`createNativeMouseAdapter` when it is constructed. The adapter reports `mouse-unbound` until `bindMouse()` has bound
the app's input surface, and support is refreshed on bind and unbind. Native and runtime declarations intersect, and
the core launch policy alone decides `enabled`. A disabled Mouse therefore refuses as `kind-disabled`; it is never
silently omitted. State records are negotiated explicitly. A runtime whose every adapter implements ordered
state/gap records sends `stateRecords: 1`, native code forwards only that exact value, and the core puts it in the
target descriptor. The consumer then applies the broker's whitelist: source observations, boundary state and gap
records, and cleanup `cancel`. Derived, replay and cleanup observations are refused.

**Delivery boundary.** The existing recorder transport resolves the unique running authorized managed app or
standalone Hands target from the core capability; multiple eligible targets refuse without a chooser. Real-CEF
fixtures play synthetic v3 writer-created clips through that normal resolver, selected sole reader, existing backend,
real broker and actual native mouse/Runtime hands sinks. No fixture target-kind remapping is required. The backend retries the broker's pre-application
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
snapshot contradicts the transition, cleanup/derived/replay action origins, more than one admitted mouse track, or
a mixed target lacking negotiated frontiers/independent kind results. Disabled or unavailable support is a refusal, never an omitted track.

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
blur and cancel records neutralize and continue as ordinary time. Capture persists an explicit cancel before each
exclusive excluded-interval frontier; an unknown checkpoint alone cannot clear an already-held replay button.
Delivered chord edges represented as pointer moves with a changed `button` refuse as
`unsupported-button-transition` at capture, whole-clip normalization and runtime preflight. Ordinary held movement
(`button:-1`) and explicit normalized down/up transitions retain their existing semantics; this is not silent
reinterpretation of a delivered move as a press or release.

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
that token, both native slots and replay ownership are freed, and live input returns unconditionally without
waiting for neutral evidence; late receipts are ignored. The app may still hold the press it received because
cleanup was never verified, which remains an explicit `cleanup-unverified` replay result, not a restored-live claim. The bridge now shares one per-kind lane for ownership, data and reserved cancellation slots,
kind-routed guard receipts, takeover and focus/lane loss; mouse packets, refusal codes and dispatch stay unchanged.
If the core lane is lost while replay holds a button, native code runs the same bounded cancellation on the
surviving document, armed before the document learns it is retired. Every cleanup transaction owns its original
document address, token and five-second deadline from creation, including Pause, blur, release and takeover
(and a cancellation using the data association). Lane loss changes it to Lost without extending that deadline.
Live neutral evidence may clear the separate live-resync address but cannot discard or unbound cleanup.
Every transaction-ending path uses the same terminal function: confirmation, failure, expiry, cancellation,
abandonment, slot replacement and document loss. On expiry or **any unverified cleanup end**, it disarms exact
guard tokens, frees both slots, releases policy ownership and clears live-muting state unconditionally. This is
**fail-open for the owner's own live input**: even an aborted caller, failed release or same-document hash
retirement with the core lane still connected cannot keep the mouse muted past the cleanup deadline. The next
fresh live down/up must deliver its ordinary click without a preliminary neutral event. The old replayed press
may remain held in app state, so the replay reports `cleanup-unverified`; this is not app-state rollback or proof
of neutralization. A later replay adoption may stay refused, but that cannot mute live input. Late receipts do nothing.

**Live fencing.** While replay owns the pointer, presenter mouse input is never delivered to CEF. Native code still
tracks it, scoped to the app window. For a **verified** release, if a live button went down during the lease, release answers
`resynced: false` and the target waits until a live up supplies neutral evidence. The adapter then acknowledges the
resync. No OS hooks, no polling of modifiers or buttons, and no focus activation.

**Coverage and limits.** The real-CEF fixture covers coordinates, all five buttons, modifiers, wheel with default
scrolling and fractional deltas, back/forward chords, prevented downs, same-point moves (no-op unless modifiers
change), a live press held at adoption, core-lane loss during a hold, Pause/seek/Stop/focus loss during holds, live fencing and
resync, and a page-forged early receipt. The pure fail-open table now covers seven cleanup kinds against nine
interruptions and on-time/late/absent receipts for each of mouse and hands (189 rows per kind); real CEF additionally covers pending Pause with hash retirement,
navigation and caller abort, including an absent receipt past the production 5000 ms deadline. Moves with nothing held that leave the surface are not delivered: there is
no off-surface hover. A move is a no-op only when its point, modifiers and buttons are all unchanged. Wheel `line`/`page` units and nonzero Z are
refused before adoption. Chromium drops input sent before a document's first contentful paint. Such an event never
reaches the guard, so its consume times out and the lease fails closed rather than counting undelivered input.

## Managed hands replay

**Admission.** An authorized running app with Hand selected and matching native/runtime support advertises
`hands/provider-hands-v1/raw`, including stereo. Runtime policy must be `native`; missing compiled support cannot
be supplied by a page declaration. Disabled/unavailable supported kinds refuse before gates/reset. The normalizer requires exactly one representable hands track for any hands-capable target, not merely a target
labelled Hands. Unsupported tracks remain reported. Compatible mixed targets admit mouse and hands together;
mouse's existing mono/mapping restrictions still apply, so unavailable supported kinds refuse the whole set.

**Processing and time.** `createNativeHandsAdapter` uses the Runtime's existing `RecordedHandSource` and
`HandFrameIngress`, current profile/correction/geometry, gestures, scene mapping, interaction and optional mesh.
Geometry applies once; recorded settings have no authority. The ordinary live channel keeps draining and tracking
source health, but muted observations cannot enter ingress, interaction or mesh. Acquisition is unchanged.
The mapped input clock drives hand processing/support/contact/mesh pose ages; CPU, control and transport budgets
remain wall time. Mesh is optional and its completion is not an input ACK.

Targets and consumers negotiate additive `inputFrontiers: 1`; only negotiated core consumer requests include
optional `nextInputOffsets` (kind to next unconsumed due offset). The broker carries first/next offsets through
adopt, controls/reset and reconstruction completion. Managed sampling is monotonic, clamped to that frontier and
Out, and frozen during Pause/warm-up. With no frontier, ordinary gap aging remains. Consume-0/sample-32/receive-16
therefore samples no farther than 16 without weakening the shared source's event-frontier check. Older consumer
shapes and standalone Hands scheduling remain unchanged. Mixed sources provide real per-kind frontiers rather
than guessing them from a global successor.

**Discontinuities.** Seek/range silently reconstruct `[max(0,P-1000),P)`, including before In when needed, with at
most 2,000 observations/five wall seconds. This is the accepted causal approximation, not app-state rewind or
full-history equivalence. Hidden gestures, contacts, derived pointers and mesh dispatch do not fire. Paused seek
keeps the target paused. Pause freezes continuous hand drawing, mesh/hold and input time; Resume cancels old holds
without click and requires later visible evidence before re-arming.

Adoption, seek/range and return to live reset owned gestures, contacts, drag and hand-derived DOM pointer presses.
Initially pinched/grabbed/contacting poses cannot activate. Actual visible neutral (using configured release
thresholds, not cold-start debounce), full volume exit or front-side poke retraction must precede a distinct later
eligible closing/re-entry/approach. Hidden history, stale/missing hands and repeated renders never supply that
proof. Reused identities cannot inherit an old armed barrier. Ordinary live behavior before a managed discontinuity
is unchanged.

**Cleanup and live return.** Hands has an empty takeover, no mouse-style native blur injection and token-bound
`hands-lost` cleanup acknowledged after actual runtime cancellation. Pause/seek/range/release controls use the same
reserved lane transaction and original deadline. Stop, Out, focus loss, hash retirement, navigation, lane loss and
caller abort all end through the shared terminal function. Any unverified ending frees both slots, ends ownership
and clears live muting by the original five-wall-second deadline, independently of the caller or rendering. Runtime
also bounds cleanup without render ticks. Old pinch/grab/pointer holds cancel without click; late receipts cannot
cancel new live input. `cleanup-unverified` describes missing proof, not successful app-state rollback.

Verified release discards muted data and requires a newer source sequence, post-release capture and the ordinary
250-ms age/future/uncertainty bounds. A paused release also needs post-Resume capture. Unverified cleanup still
ends muting unconditionally; fresh live input and discontinuity barriers prevent cached poses/inherited activation.
No publication means Waiting/Stalled, not device fallback or synthetic empty input.

**Synthetic evidence.** The actual Runtime in real CEF (GPU drawing stubbed only) receives writer-created v3
hands data through the sole reader, existing backend and real native lane. Tests cover current geometry once,
ordered applied receipts, Pause/seek/range/Stop/Out, contact re-arm, no-render cleanup, stereo and admission refusal.
The same cleanup/interrupt/receipt table binds both kinds; hands rows keep the core lane connected except for the
explicit lane-loss interruption, include production-deadline absent receipts, and demonstrate fresh live return
and ignored late replies. Shared volume/poke/modal and pinch/grab contact oracles also run through the actual
managed Runtime. This is neither physical tracker acceptance nor certification of arbitrary app callbacks.

## Managed mixed input

A compatible v3 clip automatically admits both represented tracks under one lease, global ordering/credit and
shared transport. Equal offsets retain recorded clip order. Registered policies own normalization, track limits
and history: mouse uses its strict-before checkpoint plus required digital transitions; hands uses the accepted
one-second causal prefix. The backend merges those history plans once, applies each track's own window/budget
and reconstructs silently before the common Playing/paused preview acknowledgement.

Play, Pause, Resume, seek, the existing In/Out range, Stop and Out act on the complete set. Pause cancels mouse
buttons without click while freezing continuous hands; reset/Resume uses normal re-arm. Stop and verified file
end cancel both kinds without stopping the app. Max duration remains the capture owner's active-time setting;
playback only honors its finalized file frontier. No repeat mode, recording change or new UI is introduced.

Independent native kind results are negotiated without extending initial bind: new runtimes request
`kindResultProtocol: 1` through the old-compatible ready packet, and new hosts confirm separately before advertising
`kindResults: 1`. Old runtimes still receive exactly the three-field bind; new runtimes send no kind-result packets
to old hosts. Either older peer retains single-kind playback and cannot advertise mixed support accidentally.

Each kind's original cleanup token/address/deadline ends independently through the sole terminal function,
including an owned ending without an outstanding transaction. A failure promptly initiates the other owned kind's
bounded cleanup, preserving any existing deadline. Shared playback fails rather than silently dropping a track;
`kindResults`, `failedKinds` and the aggregate reason retain cleanup facts independently of replay-admission quarantine.
Unverified ownership/muting ends fail-open, while verified kinds retain their ordinary live barriers. Late receipts
cannot cancel fresh live input. A tentative hand gate waiting for mouse takeover also cancels the old live hold,
even before the hand replay source becomes active. This does not promise rollback of unverified application state.

Synthetic evidence includes 1,512 two-active-kind native model rows and 567 actual CEF ending/interruption/receipt/
withheld-kind rows, plus production-five-second absent receipts and writer-to-CEF transport cases. Every row must
start its named ending and assert its actual result. Live-return checks use genuine fresh synthetic native captures,
not invented ACKs; cleanup failures are surfaced only after test processes/servers are disposed. No tracker or
physical-device acceptance is claimed.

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
