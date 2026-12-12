# Recorded input delta

## ADDED Requirements

### Requirement: Managed Desktop keyboard and text delivery

A compatible managed Desktop consumer SHALL replay admitted keyboard input through the actual native key, character and IME entry points of the running app: key down and up with code, location, modifiers and repeat; typing as typing; and composition. Each text transaction SHALL have exactly one delivery route, so committed text is delivered once. Unrepresentable data SHALL refuse before gate acquisition.

#### Scenario: Ordinary typing
- **WHEN** a synthetic clip records key transitions and their committed text
- **THEN** the app receives native key events and the recorded characters exactly once
- **AND** typing into editable, textarea, contenteditable and password fields matches the trace that live input produces for the same keys

#### Scenario: Text produced by a key default
- **WHEN** a recorded edit came from a key's native default, such as deletion or navigation
- **THEN** only the replayed key produces it, and the text record is acknowledged as evidence without a second insertion

#### Scenario: IME composition
- **WHEN** a recorded composition updates and then commits, or updates and then cancels
- **THEN** the app sees the composition through native IME input, and only a recorded commit inserts text

#### Scenario: Unrepresentable keyboard data
- **WHEN** preflight finds paste, drop or replacement edits, a clipboard shortcut, an unknown physical code, invalid character text, NumLock, several keyboard tracks or a mixed supported kind
- **THEN** playback refuses before changing input ownership and never reads or writes the OS clipboard

### Requirement: Applied native keyboard receipts

Keyboard consumption SHALL require the exact authorized document's private guard receipt after dispatch. Native enqueue, transport completion or render ticks SHALL NOT count. The receipt SHALL bind the existing operation, consumer, lease, timeline and event sequences, and SHALL carry the observed key facts. A mismatch with the plan SHALL fail closed. Cancellation SHALL keep reserved capacity.

#### Scenario: Native send completes before dispatch
- **WHEN** native submission succeeds but the document receipt is held or absent
- **THEN** the event remains unconsumed, no later event gains credit and timeout never counts as success

#### Scenario: Observed key differs from the recording
- **WHEN** the delivered code, location, repeat or effective modifiers, or the key with unmasked modifiers, differs from the plan
- **THEN** the lease fails with a layout mismatch after acknowledged cancellation instead of continuing with wrong input

#### Scenario: Keydown is prevented
- **WHEN** the app prevents a replayed keydown whose recording carried a character
- **THEN** the character is suppressed as the browser would suppress it, and the receipt reports that suppression

### Requirement: Replay keyboard ownership, page focus and fresh-live barrier

Adoption SHALL gate live native keyboard and IME delivery before its applied acknowledgement. Muted input SHALL only update bounded app-scoped resync state. While the lease is active, the consumer SHALL hold the page's logical browser focus without activating an OS window. Release SHALL restore the live focus state and discard muted work, and SHALL NOT turn held keys into new presses.

#### Scenario: Live typing during replay
- **WHEN** live keys or IME messages arrive while replay owns the keyboard
- **THEN** they cannot reach the app or count as replay consumption, and app-scoped state still supplies neutral evidence
- **AND** the existing shell Escape route and the debug shortcut stay live

#### Scenario: A live key is held at adoption or release
- **WHEN** the app already received a held live key or composition at adoption, or a live key is held at release
- **THEN** adoption cancels it without activation before acknowledging, and release stays awaiting live resync until neutral evidence

#### Scenario: Playback is started from the panel
- **WHEN** the app window is not the foreground window while keyboard replay owns the lease
- **THEN** replayed keys reach the app through logical page focus, and the OS window is never activated

### Requirement: Non-activating managed keyboard cancellation

Pause, adoption or reset, Stop or Out, failure, recorded blur, cancel or gap, live app focus loss, and consumer or lane loss SHALL cancel replay-owned keys, modifiers and composition before acknowledgement. Cleanup key releases SHALL reach app listeners tagged as cancellation, with default actions cancelled. Cleanup SHALL never commit a composition. Resume SHALL not re-press keys. App state SHALL NOT be rolled back.

#### Scenario: Pause while keys are held
- **WHEN** the app pauses while replay holds a key, a modifier and an open composition
- **THEN** the composition is cancelled without commit and each key is released with a tagged, default-cancelled keyup, even while rendering is paused
- **AND** Space or Enter on a focused control does not activate it, and the next live key carries no stuck modifier

#### Scenario: Focus or lane loss
- **WHEN** the app window loses focus, or the core lane or consumer disappears, during a replayed hold
- **THEN** native cleanup neutralizes the owned keys and composition on the reachable document, and ordinary gap time continues without implicit Pause

### Requirement: Checkpoint-based keyboard reconstruction

Keyboard adoption and seek or range SHALL reconstruct the latest checkpoint strictly before the position plus all later stored transitions, silently and within bounds of 65,536 records and five wall seconds. Held keys, modifiers and transactions seen in history SHALL stay blocked. Text SHALL deliver only for a transaction whose start was delivered in the current timeline. Historical keys, characters and commits SHALL never be sent.

#### Scenario: Seek into a long hold or an open composition
- **WHEN** the position falls inside a minutes-long modifier hold or an open composition
- **THEN** reconstruction sends no native key, character or IME call, and a later commit of that composition inserts nothing
- **AND** neutral evidence followed by a fresh key types normally

#### Scenario: Unknown or excessive history
- **WHEN** the checkpoint is unknown or the required history exceeds the bounds
- **THEN** input stays disarmed or playback fails, without guessing neutral state or truncating history

### Requirement: Keyboard storage projection retains one delivery route

The recorder backend SHALL normalize verified v3 keyboard tracks through the sole reader without another parser, clock or transport. Key, text and composition records SHALL map losslessly to the normalized keyboard schema, with route, transaction and composition identity preserved. Ordered state records SHALL keep their non-activating meaning. Unsupported tracks and incomplete integrity SHALL stay reported.

#### Scenario: Writer-created synthetic keyboard clip
- **WHEN** the existing writer finalizes a synthetic v3 keyboard clip and the backend is given a compatible managed target
- **THEN** its sole-reader events reach the native keyboard consumer in shared order with applied receipts and preserved integrity

#### Scenario: Keyboard checkpoint convention
- **WHEN** a keyboard checkpoint uses held labels other than `key:<code>`, a capture token or unknown fields
- **THEN** the track refuses before adoption instead of reinterpreting that state

## MODIFIED Requirements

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

#### Scenario: CapsLock on the five-button route
- **WHEN** a mouse event carries CapsLock and would be delivered through the five-button or fractional-wheel route, which cannot express CapsLock
- **THEN** whole-clip preflight and native delivery refuse it as unrepresentable modifiers instead of dropping CapsLock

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

#### Scenario: Takeover cleanup is never confirmed
- **WHEN** the adoption that cancels a live held press is cancelled or reaches its deadline before the guard confirms
- **THEN** the takeover is abandoned, the gate is released for later adoptions and live input returns only after neutral evidence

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

#### Scenario: Cancelling a multi-button hold
- **WHEN** cancellation releases one of several replay-held buttons and the browser produces a chorded pointer move
- **THEN** that cleanup move is suppressed before app listeners, and the app sees only the tagged cancellation and capture loss
