# recorded-input Specification

## Purpose

Publishes normalized typed recorded-input data and a passive common coordinator, allowing independent target adapters to share bounded ordering, input time, ownership and acknowledged state without claiming production playback support.

## Requirements

### Requirement: Input-agnostic published contract

Core SHALL publish a versioned normalized recorded-input contract with distinct registered kind/schema payloads and bounded immutable validation. A hand-only frame SHALL NOT be advertised as generic input. Existing raw hand observation SHALL remain a separate hand-specific capability. File formats/readers and production target adapters SHALL remain independent of this publication.

#### Scenario: Distinct input payloads
- **WHEN** hands, mouse or keyboard data enters the normalized boundary
- **THEN** its declared schema, fields, clocks and kind-specific budget are checked and malformed or oversized input is refused without truncation

#### Scenario: Future kind registration
- **WHEN** another codec is registered
- **THEN** it declares its own schema/bounds without creating a production target or starting a device

### Requirement: Normalized track and event provenance

Normalized tracks/events SHALL retain source identity/epoch, clock mapping/uncertainty, units/stage, original timing, per-track sequence and total clip order. Accepted copies SHALL be owned and immutable. Core SHALL NOT interpret recorder file paths, parse storage documents or create a sibling reader/index.

#### Scenario: Equal-time mixed events
- **WHEN** mouse and keyboard events share an offset
- **THEN** their recorded global clip order is retained across typed tracks rather than reordered into independent kind lanes

#### Scenario: Invalid object graph
- **WHEN** input includes accessors, unexpected fields/prototypes, cycles or nonfinite numbers
- **THEN** validation refuses it rather than retaining caller-owned mutable data

### Requirement: Normalized verified-prefix integrity

Adoption SHALL accept normalized complete or incomplete integrity metadata only with endMs equal to durationMs and an explicit reason for incomplete prefixes. State SHALL retain that integrity through release. Range/events SHALL not exceed the half-open frontier. Core SHALL validate metadata, not claim file verification; the capture reader and future scheduler own actual file/journal admission.

#### Scenario: Verified incomplete prefix metadata
- **WHEN** the caller submits reader-verified complete:false metadata with matching frontier and explicit reason
- **THEN** supported tracks can adopt within that frontier and state remains explicitly incomplete

#### Scenario: Malformed integrity or event at frontier
- **WHEN** integrity has a mismatched frontier or missing reason, or an event is at or beyond Out
- **THEN** metadata is refused before gate changes or the event is refused without consumption

#### Scenario: Complete normalized fixture
- **WHEN** integrity is omitted from a normalized fixture or legacy projection
- **THEN** state defaults to complete with duration as its end, without granting file/path access or bypassing the separate reader's verification obligation

### Requirement: Passive scoped discovery and core-only registration

Only core SHALL register current target/consumer descriptors. Extensions SHALL receive owner-scoped discovery and replay operations, not a private ingress or registration grant. The panel SHALL expose the passive capability with no production targets registered by this foundation. Discovery SHALL start no capture, hardware or adapter.

#### Scenario: No production adapter
- **WHEN** an extension queries targets before an independently delivered adapter registers
- **THEN** it receives an empty eligible target list and cannot claim working Hands, native mouse/keyboard/text or browser playback

### Requirement: Automatic supported-track set

The coordinator SHALL automatically compute all recorded tracks supported by the registered target and report unsupported track IDs without claiming delivery. At least one supported track SHALL be required. Supported disabled/unavailable tracks SHALL refuse the whole set rather than being silently omitted. Adoption SHALL be atomic for that set.

#### Scenario: Synthetic hands-only consumer
- **WHEN** a registered fixture consumer supports only hands in a mixed clip
- **THEN** hands is admitted on the full timeline and mouse/keyboard remain reported as unsupported, without implying a production Hands adapter exists

#### Scenario: Supported sink unavailable
- **WHEN** one supported kind is disabled or unavailable
- **THEN** no track in the computed set adopts

### Requirement: Exact consumer acknowledgement

Adoption, consumption and controls SHALL require matching role, target, consumer, lease, timeline and operation acknowledgements. Consumption SHALL additionally bind track/clip/track sequence. Credit SHALL not imply Playing before reconstruction acknowledgement. Native enqueue, profile/socket/HTTP success or cached availability SHALL NOT substitute for consumer evidence.

#### Scenario: Delayed old acknowledgement
- **WHEN** a role/identity/sequence mismatch or retired acknowledgement arrives
- **THEN** it grants no credit and cannot update a replacement timeline

#### Scenario: Adoption expires
- **WHEN** the five-second wall allowance expires
- **THEN** old work is cancelled and cleanup requested without claiming that realtime has already resumed

### Requirement: Exclusive scoped activity reservation

The foundation SHALL provide a shared capture/playback reservation for one canonical integration home across processes and one replay owner per target. Abort SHALL retire new commands without releasing unverified cleanup. Linked/replaced or stale unverified reservations SHALL fail closed without PID/age takeover. Discovery SHALL create no reservation.

#### Scenario: Another process reserves the home
- **WHEN** capture or playback already holds the shared reservation
- **THEN** another activity receives a conflict without takeover

#### Scenario: Cleanup identity changed
- **WHEN** release cannot verify its owned reservation
- **THEN** ownership remains unavailable rather than deleting another owner's state or claiming safe cleanup

### Requirement: Global consumption credit and backpressure

Delivery SHALL be bounded, ordered and non-coalescing across admitted tracks, with one global unconsumed-event credit. Exact duplicate receipts SHALL not reapply; conflicting/out-of-order/retired events SHALL be refused. Control/cancellation SHALL bypass data credit. Missing due data SHALL buffer/fail, not drop or burst to catch up.

#### Scenario: Key-up behind stalled movement
- **WHEN** a due pointer or hand event is pending ahead of key-up
- **THEN** key-up cannot overtake it and Stop remains available outside data credit

#### Scenario: Lost receipt
- **WHEN** consumption is uncertain
- **THEN** state reconciliation or the exact cached duplicate receipt proves the result without a second application

### Requirement: Shared isolated replay clock

All admitted tracks SHALL share a replay position/range and mapped input clock with original clocks separate. Known gaps/empty tails SHALL advance to Out; unknown missing due events SHALL buffer/fail. Control/transport/reconstruction watchdogs SHALL retain independent wall time. App/global clocks SHALL not be patched and digital idleness SHALL have no hand freshness timeout.

#### Scenario: Sparse or empty range
- **WHEN** no admitted event is due before Out
- **THEN** position advances to Out without fabricated events or indefinite waiting

#### Scenario: Expected event missing
- **WHEN** a declared due event is absent
- **THEN** the shared frontier clamps and fails on its wall allowance without silent skips

### Requirement: Acknowledged Pause and timeline reset

Pause SHALL serialize with applying consumption, freeze replay position and request digital cancellation through the consumer seam. Seek/range SHALL retire pending old-generation work and install a new bounded reconstruction timeline before Playing. Target Pause SHALL be preserved. Resume SHALL skip no clip time and SHALL not restore held presses automatically.

#### Scenario: Minute-long Pause
- **WHEN** a fixture consumer pauses with held keys/modifiers/buttons and a staged future event
- **THEN** cleanup is acknowledged, position stays frozen for a minute and the staged event is not falsely consumed

#### Scenario: Seek retires work
- **WHEN** seek replaces a pending timeline
- **THEN** its old event/ACK cannot apply to the replacement and silent reconstruction must complete before playback

### Requirement: Bounded silent digital-state helpers

Digital helpers SHALL reconstruct checkpoints and intervening state without historical input actions, text or physical capture. Held controls SHALL stay disarmed until release/neutral then an eligible new press. Unknown state SHALL remain explicitly disarmed. Keys/buttons/modifiers/composition/transaction and logical capture history SHALL be bounded; helper state SHALL NOT certify native/DOM effects.

#### Scenario: Seek into a minutes-long hold
- **WHEN** a checkpoint and silent history describe a key/modifier/button held long before position
- **THEN** state is reconstructed without a one-second lookback, restored down, click, old text or physical capture

#### Scenario: Gap or focus boundary
- **WHEN** an unknown gap, blur, cancellation or lost capture enters the digital helper
- **THEN** affected state is neutralized/disarmed and ordinary known gap time does not invent an explicit-resume pause mode

### Requirement: Typed transaction and origin safety

Keyboard data SHALL distinguish key intent from text/composition transactions with one declared route. Digital helpers SHALL refuse conflicting routes and prevent duplicate or cancelled text commits. The coordinator SHALL refuse derived, replay and cleanup origins as recorded source delivery. Synthetic typing SHALL include editable/secure fixture cases without implying native default-action coverage.

#### Scenario: Key and text share a transaction
- **WHEN** the fixture represents both key intent and committed text
- **THEN** the declared route yields a single logical commit rather than duplicate key-default and text insertion

#### Scenario: Non-source origin
- **WHEN** delivery is tagged derived, replay or cleanup
- **THEN** the coordinator refuses it as source input

### Requirement: Safe release and live-resync hooks

Stop, Out, failure and retirement SHALL revoke old work and request consumer cleanup. The coordinator SHALL retain failed/busy or awaiting-live-resync ownership until exact resync evidence arrives or core asserts the consumer retired. It SHALL not start/stop producers or claim actual native/live readiness from helper state alone.

#### Scenario: End inside a gap
- **WHEN** position reaches Out without another event
- **THEN** core releases independently of a final plugin command without looping or stopping the app/module

#### Scenario: Unverified live state
- **WHEN** release lacks a resynced acknowledgement
- **THEN** ownership remains awaiting-live-resync or failed rather than falsely reporting restored live delivery

### Requirement: Test-only shared conformance and truthful support

The foundation SHALL publish one versioned test-only trace/oracle harness with common/hands/mouse/keyboard subsets. The hands subset SHALL retain its contact-rearm oracle for future adapters. Production entries SHALL contain no fixtures/test drivers. Inert consumer success SHALL certify foundation mechanics only, not production contact, native typing, pointer capture or transport/UI integration.

#### Scenario: Adapter consumes shared cases
- **WHEN** a downstream test imports the published testing entry
- **THEN** it receives the common and supported-kind oracle without copied expectations or fake consumption from clock advancement

#### Scenario: Production import or passive discovery
- **WHEN** normal code imports the API or lists targets
- **THEN** no test driver activates and no target capability is inferred from schema or fixture availability

### Requirement: Managed recorded-input document authority
Core SHALL bind managed replay registration to one running host, its actual browser main frame and current document generation. Only the exact root or core-approved Launcher-child route and its launch input policy SHALL be eligible. Navigation, document replacement, renderer loss, child transition and run retirement SHALL revoke rather than transfer that authority. Extensions SHALL NOT receive registration authority.

#### Scenario: An approved child replaces the root
- **WHEN** the current managed document changes to an explicitly approved child route
- **THEN** the old consumer permit and lease are retired
- **AND** a new consumer incarnation uses the child's core-supplied enabled kinds

#### Scenario: Unmanaged or stale registration is refused
- **WHEN** a package, ordinary browser, foreign browser/frame, unknown route or retired document attempts registration
- **THEN** no managed replay target is registered

### Requirement: Atomic managed consumer kind-set adoption
A managed consumer SHALL validate the complete broker-selected track set before changing source gates, acquire each admitted kind once and acknowledge adoption only after every selected sink applies its reset. Failed acquisition SHALL retain tentative ownership until acknowledged rollback. Applied receipts SHALL echo exact role, identity, sequence and track set. Unrelated live kinds SHALL remain untouched.

#### Scenario: One admitted sink fails
- **WHEN** one sink fails after another selected kind has acquired its gate
- **THEN** every tentative selected gate is cancelled and released through the serialized consumer boundary
- **AND** unverified cleanup cannot report live restoration or admit a replacement lease

#### Scenario: Capabilities are not inferred from codecs
- **WHEN** no real kind sink and native lane are registered
- **THEN** no production replay target or native key, text, pointer or hand delivery support is advertised

#### Scenario: Consumer application precedes the receipt
- **WHEN** a selected sink has not completed adoption or an applied control
- **THEN** neither transport receipt nor a rendered frame supplies its applied ACK
- **AND** the broker's deadline and generation fences remain authoritative

### Requirement: Playback consumes the sole contained reader

The recorder scheduler SHALL consume the capture foundation's single bounded reader for v2/v3 preflight, hash, tracks, ordered iteration and checkpoint lookup. It SHALL NOT parse raw files or build a second index. It SHALL pin contained selected IDs/revisions, retain incomplete integrity and reject unfinalized journals. Iteration SHALL finish/cancel before reader close on every terminal path.

#### Scenario: Mixed or incomplete verified clip
- **WHEN** the sole reader verifies a v3 clip, including a finalized complete:false prefix
- **THEN** playback retains its duration/integrity, admits the target-supported set and never consumes events at or beyond the verified Out frontier

#### Scenario: Legacy v2 clip
- **WHEN** the reader returns its normalized v2 hand track
- **THEN** scheduling preserves that hand-only provenance and original bytes without another parser or migration

#### Scenario: Selected file changes or reader is busy
- **WHEN** pinned identity/revision changes or a seek replaces an active iterator
- **THEN** old work retires, the iterator is settled before checkpoint/new iteration/close, and no stale result can deliver input

### Requirement: Storage state records retain ordered meaning

Normalization SHALL preserve original clocks, identities, clip/track order and state-only records. Checkpoint, focus, cancel, gap and clock-segment records SHALL have bounded non-activating handling through the same ordered frontier, not fabricated poses or silently lost sequences. Unsupported tracks SHALL be reported; an admitted kind without a lossless normalizer or within-budget representation SHALL refuse before adoption.

#### Scenario: Checkpoint between equal-time publications
- **WHEN** a checkpoint/state record occurs between admitted publications
- **THEN** it is acknowledged as non-activating state in recorded total order without inventing capture, click, text or a false data gap

#### Scenario: Unsupported mouse and keyboard in Hands
- **WHEN** a mixed clip targets the hands-only Hands adapter
- **THEN** other tracks remain stored/reported and cannot enter orbit, panel controls or a private unadvertised sink

#### Scenario: Supported kind cannot be normalized
- **WHEN** an actual target supports a track whose mode, state or bounds cannot be represented losslessly
- **THEN** the complete computed set refuses rather than omitting that supported track, truncating data or guessing text/default routes

### Requirement: Backend scheduler owns bounded pacing and reconciliation

The scheduler SHALL retain one global unconsumed event and bounded read-ahead, obey actual credit/state and preserve same-time order. Commands SHALL bind current lease/consumer/timeline; uncertain responses SHALL reconcile without blind resend. Pause, seek, range, Stop and Out SHALL retire or freeze the correct work without depending on drawer visibility or render ticks.

#### Scenario: Stalled consumer and closed drawer
- **WHEN** a due observation awaits consumption and the drawer closes
- **THEN** it cannot be overtaken/dropped, controls remain available and backend deadlines/state continue without a UI clock

#### Scenario: Seek or range supersedes data
- **WHEN** a new position/range replaces pending work
- **THEN** the previous generation cannot deliver, reconstruction uses the reader's causal history/checkpoints and the latest acknowledged state owns position

#### Scenario: ACK after an acknowledged cancellation generation
- **WHEN** Stop or reset revokes a request while its exact consumer ACK is in flight
- **THEN** the known retired ACK grants no credit and does not retire the healthy current consumer; a wrong identity still fails closed, and verified target retirement cannot be overwritten by late cleanup failure

#### Scenario: Out inside empty tail
- **WHEN** the declared admitted merge ends before Out
- **THEN** known gap time reaches Out and core releases without looping or waiting for a final browser command

### Requirement: Single acknowledged drawer transport

The recorder's header transport SHALL control one selected clip through acknowledged backend state and revision-safe seconds-to-milliseconds conversion. Selection SHALL release the former lease before changing without auto-Play. Stop SHALL retain position without stopping the target. The technical plugin identity SHALL remain, with no track chooser, extra player or speed/loop; Play and Stop are icon buttons named by their tooltips.

#### Scenario: Drag races a newer selection
- **WHEN** range/position edits overlap a selection or response-generation change
- **THEN** stale edits cannot retarget another clip and only the latest admitted acknowledged state updates the transport

#### Scenario: Paused target or position at Out
- **WHEN** Play adopts an already-paused target or restarts from Out
- **THEN** Pause is retained, and an explicit restart uses In without pretending a file open or profile response means Playing

#### Scenario: Capture or active file conflict
- **WHEN** capture owns the shared activity reservation or an edit/delete conflicts with an active clip
- **THEN** playback/file mutation refuses safely using the common ownership and library revision guards, never an independent in-memory-only flag

### Requirement: Ordered managed native consumer lane
Managed native recorded input SHALL use an authenticated, document-bound lane separate from latest-wins pose delivery. It SHALL retain one global unconsumed event and reserved control/cancellation capacity with finite byte/count bounds. Adoption, event and control results SHALL be exact applied consumer receipts, not network admission, native enqueue or rendered frames.

#### Scenario: An event stalls before another kind
- **WHEN** a managed consumer has not applied the first admitted event
- **THEN** a later kind cannot overtake it or gain independent credit
- **AND** Stop/reset remains available without waiting for the data slot

#### Scenario: Old or forged receipt
- **WHEN** a receipt has a wrong role, operation, run, browser/context, nonce, consumer, lease or timeline binding
- **THEN** it cannot grant credit or update replacement authority

#### Scenario: No production kind implementation
- **WHEN** the current runtime has no registered real kind sink
- **THEN** the connected lane advertises no production replay target or native input mode

### Requirement: Native authority lifecycle and cleanup-only return
Native data admission SHALL require the owning managed host and actual CEF main-frame/context. Core SHALL resolve exact root or approved-child input policy independently of page claims. Context loss, navigation, reconnect or host loss SHALL retire old data authority. A retired consumer SHALL retain only the exact cleanup path; replacement registration SHALL wait for verified cleanup.

#### Scenario: Launcher-child document transition
- **WHEN** the actual native frame moves from the root to a core-approved child
- **THEN** the prior consumer/lease is retired and the new incarnation uses the child policy
- **AND** copied URL metadata in an ordinary browser or foreign frame grants nothing

#### Scenario: Consumer cannot prove release
- **WHEN** the retired consumer is unreachable or cannot acknowledge cleanup/live resync
- **THEN** activity remains failed/busy or awaiting verified resync rather than falsely reporting restored live delivery

### Requirement: Managed Desktop mouse delivery

A compatible managed Desktop consumer SHALL replay admitted absolute mouse input through its actual native app surface, preserving represented position, buttons, modifiers and wheel semantics. Mapping SHALL use the current view without OS pointer movement, viewport replacement or direct target activation. Unrepresentable modes, mappings or events SHALL refuse before gate acquisition rather than be truncated or omitted.

#### Scenario: Current app size differs from capture
- **WHEN** a supported absolute mouse clip is played in the same running app at a different viewport size or scale
- **THEN** normalized position maps to that current app surface exactly once and normal app listeners and SDK picking receive it
- **AND** original coordinates, viewport and timing evidence remain unchanged in the recording

#### Scenario: Button drag and wheel
- **WHEN** supported left, middle, right, back or forward button transitions and signed horizontal or vertical pixel wheel events are delivered
- **THEN** the actual native document receives the represented input and ordinary supported defaults without duplicate actions

#### Scenario: Unrepresentable mouse data
- **WHEN** preflight encounters relative or pointer-lock input, incompatible mapping, unrepresentable wheel units or Z, or an unsupported button/modifier combination
- **THEN** playback refuses before changing input ownership and reports the incompatibility without dropping the supported track

### Requirement: Applied native mouse receipts

Mouse consumption SHALL require evidence from the exact authorized document's actual dispatch boundary after represented processing, not native enqueue, transport completion, render ticks or helper state. Each receipt SHALL bind the existing role, operation, consumer, lease, timeline and event sequences. Cancellation SHALL retain reserved capacity independent of data credit and rendering.

#### Scenario: Native send completes before dispatch
- **WHEN** native submission succeeds but the document dispatch receipt is held or absent
- **THEN** the event remains unconsumed and no subsequent event gains credit
- **AND** Stop or reset can revoke it without a render tick

#### Scenario: Duplicate or retired receipt
- **WHEN** an exact duplicate receipt or a callback from a retired mouse operation arrives
- **THEN** the duplicate cannot redispatch the event and the retired callback cannot mutate or acknowledge a replacement consumer

### Requirement: Replay mouse ownership and fresh-live barrier

Adoption SHALL gate live mouse before its applied ACK. Verified release SHALL use app-scoped neutral/live resync without replaying muted state. Unverified cleanup SHALL instead free native gates and return live input unconditionally, reporting cleanup-unverified rather than claiming the app's old press was released. Replay admission may remain unavailable; unrelated live kinds and shell controls SHALL remain independent.

#### Scenario: Fresh live input arrives during replay
- **WHEN** live movement, button or wheel input arrives before or during mouse replay ownership
- **THEN** gated or old-generation input cannot reach the app or masquerade as replay consumption
- **AND** app-scoped physical state can still supply the later neutral/resync barrier

#### Scenario: A physical button is held at release
- **WHEN** replay releases while the app-scoped physical state includes a held button
- **THEN** release cannot synthesize a press from that state, and later neutral evidence followed by a fresh down is required for activation

#### Scenario: No trustworthy live snapshot
- **WHEN** release cannot establish app-scoped focus or physical state
- **THEN** replay state remains awaiting-live-resync or failed rather than claiming verified cleanup or polling unrelated desktop input
- **AND** an unverified cleanup end must not mute the owner's live input

### Requirement: Non-activating managed mouse cancellation

Pause, adoption/reset, Stop/Out, failure, focus or capture loss and retirement SHALL cancel replay-owned buttons, modifiers, drag and capture before acknowledgement. Cleanup SHALL not take the ordinary release activation path or generate click, auxiliary activation or drop defaults. Cancellation can remain app-observable and SHALL NOT promise app-state rollback. Resume SHALL not recreate held presses.

#### Scenario: Pause during a captured drag
- **WHEN** the app pauses during a replay-owned press and capture
- **THEN** native and SDK mouse state becomes neutral without click, auxiliary activation or drop, even while rendering is paused
- **AND** Resume leaves the control disarmed until release or neutral evidence followed by a later eligible down

#### Scenario: Pause acknowledgement overlaps a due record
- **WHEN** the backend sends the next due record while the target's Pause acknowledgement owns the control slot and the broker refuses it before delivery
- **THEN** the backend retries the identical record within the five-second deadline instead of stopping, skipping or duplicating it

#### Scenario: Focus or capture boundary
- **WHEN** recorded blur, cancel or capture loss enters the mouse track
- **THEN** affected state cancels and ordinary gap time continues without implicit Pause-until-explicit-Resume or OS focus activation

#### Scenario: Consumer or sink authority disappears
- **WHEN** actual document authority, focus-required sink or mapping is lost for a due mouse event
- **THEN** old work is revoked and playback fails or releases without silently consuming that event
- **AND** unverified cancellation retains failed or awaiting-cleanup ownership

#### Scenario: Hand-derived pointer coexists
- **WHEN** replay mouse cancels beside unrelated live hand-derived pointer input, including a numeric pointer-ID collision
- **THEN** only leased mouse state is cancelled and hand-derived input cannot be mistaken for physical mouse or resync evidence
- **AND** an ownership combination that cannot be isolated refuses before adoption rather than resetting all input

### Requirement: Checkpoint-based mouse reconstruction

Mouse adoption and seek/range SHALL reconstruct bounded checkpoint state and all required intervening transitions silently through the sole reader. The hand-only one-second warm-up SHALL NOT replace digital history. Held or unknown state SHALL remain disarmed rather than restore downs, physical capture or historical actions. Reconstruction SHALL complete within its wall and state bounds or fail safely.

#### Scenario: Seek inside a minutes-long hold
- **WHEN** a synthetic checkpoint and history describe a mouse button or modifier held minutes before the requested position
- **THEN** reconstruction includes the required history without native clicks, scrolling, downs or capture restoration
- **AND** no scene, document or other app state is rewound

#### Scenario: Equal-time checkpoint and transitions
- **WHEN** checkpoint lookup returns an offset shared by multiple stored transitions
- **THEN** bounded reconstruction treats the complete equal-offset group deterministically without missing required state or emitting actions

#### Scenario: Unknown or excessive reconstruction
- **WHEN** checkpoint semantics are unknown or required history exceeds finite reconstruction budgets
- **THEN** input remains explicitly disarmed or playback fails without guessing neutral state, truncating history or claiming reconstruction success

### Requirement: Mouse storage projection retains ordered state

The existing recorder backend SHALL normalize verified v3 mouse tracks through the sole bounded reader without another parser, index, transport or clock. Ordered checkpoints, focus, cancellation, gaps and clock segments SHALL retain non-activating meaning and provenance. Managed state-record support SHALL be negotiated from implemented sinks. Unsupported tracks and incomplete integrity SHALL remain honestly reported.

#### Scenario: Writer-created synthetic mouse clip
- **WHEN** the existing writer finalizes a synthetic v3 mouse clip and the backend is supplied a compatible managed target
- **THEN** its sole-reader events reach the actual native mouse consumer in shared offset and clip order with applied receipts and preserved integrity

#### Scenario: Boundary records surround mouse actions
- **WHEN** state and mouse actions share offsets in an admitted track
- **THEN** every admitted record uses the same global sequence and credit, including a non-activating cancellation receipt
- **AND** cleanup-origin action observations and derived or replay origins remain refused

#### Scenario: Other stored kinds remain unsupported
- **WHEN** a synthetic recording contains other kinds without a managed native adapter
- **THEN** those tracks remain stored and reported unsupported without mouse support implying keyboard, text or managed hand delivery

### Requirement: Shared per-kind native lane

The managed native bridge SHALL run every native-delivered kind through one shared lane machinery: per-kind ownership, one data and one reserved cancellation association, token-bound guard receipts, takeover before adoption, focus-loss and lost-lane cleanup. Adding a kind SHALL NOT change another kind's packets, refusals or outcomes.

#### Scenario: Mouse behaviour is unchanged by the shared lane
- **WHEN** existing managed mouse replay, takeover, focus loss, Pause, Stop and core-lane loss run on the shared lane
- **THEN** ordinary delivery retains its native events, receipts, refusals and verified live resync, with unverified cleanup using the explicit fail-open rule below

#### Scenario: Multi-kind adoption waits for every takeover
- **WHEN** an adoption admits several native kinds and one kind's takeover is still unconfirmed
- **THEN** the renderer does not see the adoption until every admitted kind's takeover completed
- **AND** a failed takeover refuses the whole adoption and abandons every gated kind

### Requirement: Bounded native cleanup after core-lane loss

Native cleanup SHALL own its document, token and deadline from creation. One terminal function SHALL disarm exact tokens and, on expiry or any unverified end, free both slots, release native ownership and return live input unconditionally. It SHALL report cleanup-unverified, not claim the app's old press was released. Replay admission may remain unavailable; live input SHALL NOT stay muted. Late receipts SHALL change nothing.

#### Scenario: Takeover unconfirmed when the core lane is lost
- **WHEN** the core lane is lost while a takeover guard has not confirmed
- **THEN** by its native deadline the guard and ownership are ended and live input returns without requiring neutral evidence or another release caller

#### Scenario: Release unconfirmed after policy ownership ended
- **WHEN** release has ended policy ownership but its cancellation guard is still unconfirmed as the core lane is lost
- **THEN** the reserved cancellation becomes Lost and retains its own original address, token and creation-time deadline even if live neutral evidence cleared the separate ownership address
- **AND** after expiry a fresh live down/up without an intervening move produces its ordinary click rather than an old cleanup cancellation

#### Scenario: Cleanup and live interleavings retain transaction lifetime
- **WHEN** Pause, blur, release or takeover cleanup meets no event, live move/up/down, focus loss, hash retirement, navigation, core-lane loss or caller abort, with on-time, late or absent receipts
- **THEN** every unverified end disarms its guards, frees both slots and releases native ownership unconditionally by the original deadline, and a fresh live down/up clicks once without a prior neutral event
- **AND** on-time verified Pause or blur can retain its active replay until normal Stop, whose verified release retains ordinary neutral resync

#### Scenario: Same-document retirement interrupts pending Pause cleanup
- **WHEN** a hash change retires the consumer while Pause cleanup is pending and its release fails behind that occupied slot
- **THEN** cleanup ends through the fail-open terminal function even while the core lane stays connected, reports cleanup-unverified and permits the next fresh live down/up to click once

#### Scenario: Late receipt after expiry
- **WHEN** the withheld guard receipt arrives after the deadline expired
- **THEN** no native input, cancellation or capture loss is produced

### Requirement: Managed hands delivery through current processing

An authorized managed app with Hand selected and matching native/runtime support SHALL admit one representable hands track as its hand input, including in stereo. Replay SHALL reuse current hand processing, profile, correction, geometry, interaction and optional mesh settings. Live hand observations SHALL not enter that pipeline while replay owns hands; acquisition and unrelated input SHALL remain unchanged.

#### Scenario: Writer-created hands clip reaches the app
- **WHEN** a synthetic v3 hands clip passes the sole reader and existing backend into a compatible managed target
- **THEN** each admitted observation and ordered state record reaches the actual app hand consumer in offset/clip order before its consumption ACK
- **AND** current geometry applies once without loading recorded settings or substituting mesh/render/socket completion for consumption

#### Scenario: Missing support or multiple hand sources
- **WHEN** Hand is disabled, required native/runtime support is absent, or multiple supported hand tracks cannot be represented
- **THEN** support is absent or adoption refuses before gates change, without silently dropping an otherwise supported track

#### Scenario: Mixed supported kinds remain deferred
- **WHEN** a target peer lacks negotiated frontiers or independent per-kind cleanup receipts needed for mixed supported-kind transport
- **THEN** preflight refuses mixed playback before changing ownership, while unsupported stored tracks remain honestly reported

#### Scenario: Mixed supported kinds share transport
- **WHEN** the backend is asked to play supported mouse and hands tracks into the same authorized managed app
- **THEN** both adopt together and every admitted event follows the shared clock, global order and applied consumption credit
- **AND** unsupported stored tracks remain honestly reported without entering another sink

### Requirement: Negotiated managed hand sampling frontier

Managed consumers SHALL optionally negotiate a per-kind next-unconsumed input frontier through additive request fields without changing capability version. Hand sampling SHALL advance monotonically no farther than that frontier or Out, freezing during Pause/reconstruction. Absent frontiers SHALL preserve ordinary gap aging. Older consumers and standalone Hands behavior SHALL remain unchanged; strict event-frontier validation SHALL not be weakened.

#### Scenario: Transport jitter after the first observation
- **WHEN** offset 0 is consumed, the next hand observation is at 16, and sampling would otherwise advance to 32 before it arrives
- **THEN** sampling clamps at 16 and the correctly ordered observation can be consumed without an event-frontier error or dropped input

#### Scenario: Older consumer or event-free tail
- **WHEN** a consumer did not negotiate frontiers, or no next observation is known
- **THEN** older request shapes are preserved, and a managed hand gap ages normally rather than holding a cached pose indefinitely

### Requirement: Managed hand discontinuity and silent reconstruction

Managed hands SHALL use shared cancellation and contact re-arm semantics on adoption, seek/range and return to live. Seek SHALL silently process the causal one-second prefix, bounded to 2,000 observations and five wall seconds, without historical actions or mesh dispatch. Pause SHALL freeze continuous hand state/input time; Stop, Out and failure SHALL cancel runtime-owned holds independently of rendering without activation or app-state rewind.

#### Scenario: Seek into an existing contact
- **WHEN** reconstruction and the first visible pose describe a pinched/grabbed hand, an overlapped volume or a penetrating/modal poke
- **THEN** no historical start, press, click or activation occurs and hidden history or repeated captures cannot arm it
- **AND** only later visible neutral/full-exit/front-side-retraction evidence followed by eligible new contact restores ordinary interaction

#### Scenario: Pause and paused seek
- **WHEN** a target pauses for a minute and seeks while paused
- **THEN** hand time, drawing, mesh and continuous hold do not age or create new interactions, the acknowledged preview stays paused, and later Stop cancels its holds

### Requirement: Managed hands share bounded fail-open cleanup

Every managed hand cleanup SHALL use the shared native lane's original token/address/deadline and sole terminal operation. Any unverified ending or deadline expiry SHALL free both slots, end replay ownership and clear replay muting unconditionally within five wall seconds, even after caller loss. Cleanup SHALL report unverified state rather than assert app rollback; late receipts SHALL have no effects. Runtime-owned holds SHALL not remain stuck after applied cancellation.

#### Scenario: Every interruption and receipt timing
- **WHEN** hand cleanup during Pause, seek/range, Stop/Out or takeover meets focus loss, hash retirement, navigation, lane loss, live observations or caller abort with on-time, late or absent receipts
- **THEN** the shared interruption/receipt matrix proves every unverified ending releases replay ownership/muting by its original deadline and fresh live observations can reach the app
- **AND** an on-time verified Pause can retain frozen continuous replay state until resume/release

#### Scenario: Release caller already disappeared
- **WHEN** the caller aborts or retires while cleanup is pending and no further release request can arrive
- **THEN** cleanup termination remains bounded independently of that caller, old replay callbacks cannot restore ownership, and a responsive runtime clears replay-owned pinch/grab/drag without activation

### Requirement: Fresh live hands after managed replay

Verified release SHALL discard muted observations and require a newer source sequence with post-release capture and existing 250-ms freshness/uncertainty checks; paused release SHALL additionally require post-Resume capture. Unverified cleanup SHALL still end replay muting unconditionally. Live discontinuity barriers SHALL prevent stale poses and inherited activation, without starting/stopping acquisition or choosing a fallback device.

#### Scenario: Muted data and reconnect seeds
- **WHEN** recent muted observations or reconnect seeds arrive after release
- **THEN** they cannot restore a cached replay/live pose or supply the fresh-capture barrier, while a later valid publication can resume normal live input

#### Scenario: Release while target remains paused
- **WHEN** replay releases while the app is paused and provider observations continue
- **THEN** replay-owned drawing/holds are cleared without unpausing the app and Resume requires a new qualifying capture rather than a paused cached hand

### Requirement: Mixed registered-kind scheduling and frontiers

All admitted kinds SHALL use one bounded ordered scheduler, replay clock and global consumption credit. Per-kind sampling frontiers SHALL describe actual next unconsumed input, not a global successor from another kind. Timing metadata SHALL remain bounded and negotiated; scheduling SHALL depend on registered kind policies rather than fixed kind names. Single-kind and older-consumer behavior SHALL remain compatible.

#### Scenario: Interleaving and equal offsets
- **WHEN** a clip interleaves mouse and hands events, including several events at the same offset
- **THEN** actual consumers apply them once in offset and clip-sequence order with no later event overtaking an unacknowledged one
- **AND** neither independent native slots nor receipt timing creates independent transport credit

#### Scenario: Another kind precedes the next hand observation
- **WHEN** mouse has several due events before the next hand observation and hand sampling would otherwise advance beyond that observation
- **THEN** the hand frontier remains the next unconsumed hand offset while the global clock respects the earliest admitted event
- **AND** correctly ordered hand delivery passes the unchanged strict event-frontier check

#### Scenario: Empty or sparse track
- **WHEN** one admitted kind has an empty track or a known long gap while another supplies events
- **THEN** the shared timeline proceeds without fabricated neutral input, hand freshness rules on mouse, or waiting for nonexistent data
- **AND** an unknown missing due event instead buffers the whole timeline and fails within its wall deadline

#### Scenario: Compatibility and future registration
- **WHEN** a single-kind clip or an older consumer is used, or a test-only future kind registers a reconstruction policy
- **THEN** existing single-kind semantics and older request shapes remain, and the generic scheduler needs no new kind-name branch

### Requirement: Atomic mixed transport and kind-specific reconstruction

Play, Pause, Resume, seek, In/Out range reset, Stop and Out SHALL operate on the complete admitted set under one transport transaction. Reconstruction SHALL use each registered kind's checkpoint/history policy silently and within its own bounds. No partial success SHALL be reported as Playing. Max-duration-finalized clips SHALL end all admitted replay at their verified frontier without a new wall-duration cap or capture change.

#### Scenario: Pause holds different input semantics on one position
- **WHEN** the app pauses with a replay mouse press and continuous hand hold
- **THEN** mouse cancels without activation, hands freezes its existing continuous state, and the common position remains fixed until Resume
- **AND** Resume cannot recreate the mouse press or inherit armed hand contact from before the discontinuity

#### Scenario: Paused mixed seek
- **WHEN** seek or range replaces a mixed timeline while the app remains paused
- **THEN** mouse reconstructs checkpoint plus required digital history and hands reconstructs only its accepted one-second causal prefix
- **AND** no historical click, scroll, pinch/grab activation or mesh dispatch occurs, and both acknowledge the same paused position before preview is committed

#### Scenario: Stop, end and maximum-duration boundary
- **WHEN** Stop, Out, end of clip or the verified end of a max-duration-finalized synthetic clip is reached, including an empty tail or paused seek to Out
- **THEN** both kinds retire staged work and cancel owned state without activation independently of rendering, while the app itself remains running

### Requirement: Independent mixed fail-open cleanup and honest degradation

Every admitted kind SHALL keep its own original cleanup token, address and five-wall-second deadline. One kind's unverified ending SHALL end only that kind's replay ownership/muting and SHALL NOT prevent other kinds' control or cleanup. Shared playback SHALL report failure and per-kind cleanup facts without silently dropping tracks, false resync or indefinite waiting; replay-admission quarantine SHALL remain separate from live muting.

#### Scenario: Only one cleanup fails
- **WHEN** one kind's cleanup receipt is late or absent while another kind completes cleanup on time
- **THEN** the confirmed kind completes independently, the failing kind returns live input by its original deadline, and the transport reports the actual degraded cleanup result
- **AND** runtime-owned mouse/hand holds cancel without click when cancellation applies, without claiming rollback of unverified application state

#### Scenario: Both kinds fail or an interruption retires authority
- **WHEN** two-kind cleanup meets focus loss, hash retirement, navigation, lane loss, live input or caller abort with on-time, late or absent receipts for either or both kinds
- **THEN** each unverified ending frees only its own slots/ownership/muting by its own original deadline and late replies cannot cancel fresh live input or reset the other kind
- **AND** every asserted case requires the named ending to have actually started and completed or failed for its specified reason

#### Scenario: Verified live barriers finish separately
- **WHEN** verified release awaits fresh hand capture but mouse has already passed its app-scoped neutral barrier, or the reverse
- **THEN** each kind follows its existing independent live-resync rule while aggregate state names outstanding work without blocking restored live input of the other kind
