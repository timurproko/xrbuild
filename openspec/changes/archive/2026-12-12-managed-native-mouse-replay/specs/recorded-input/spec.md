# Recorded input delta

## ADDED Requirements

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

Adoption SHALL gate native and runtime live mouse delivery before its applied ACK. Muted input SHALL only update bounded app-scoped resync evidence. Release SHALL discard muted work and establish a new live generation without restoring cached events or turning already-held controls into new presses. Unknown live state SHALL retain awaiting-resync ownership. Unadmitted input kinds and shell controls SHALL remain independent.

#### Scenario: Fresh live input arrives during replay
- **WHEN** live movement, button or wheel input arrives before or during mouse replay ownership
- **THEN** gated or old-generation input cannot reach the app or masquerade as replay consumption
- **AND** app-scoped physical state can still supply the later neutral/resync barrier

#### Scenario: A physical button is held at release
- **WHEN** replay releases while the app-scoped physical state includes a held button
- **THEN** release cannot synthesize a press from that state, and later neutral evidence followed by a fresh down is required for activation

#### Scenario: No trustworthy live snapshot
- **WHEN** release cannot establish app-scoped focus or physical state
- **THEN** state remains awaiting-live-resync or failed rather than claiming realtime restoration or polling unrelated desktop input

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
