# Spec Delta

## Purpose

Defines acknowledged recorded raw hand input as an alternative source for an already-running compatible consumer, preserving its processing and acquisition ownership through ordered delivery and safe time/source transitions.

## ADDED Requirements

### Requirement: Target-neutral recorded input capability

Core SHALL provide one versioned target-neutral recorded input contract. The plugin SHALL own file validation, iteration and pacing; core SHALL own target identity, exclusive admission, consumer ACK, input clocks, resets and retirement. Core SHALL NOT interpret recorder file paths or apply recorded presets.

#### Scenario: Another consumer adapter is added
- **WHEN** a later adapter supports a different kind of running hand consumer
- **THEN** it uses the same capability, frame validation, state machine and clock/reset semantics without a second recorder contract

#### Scenario: Plugin absent
- **WHEN** the recorder is absent or disabled
- **THEN** ordinary realtime processing is unchanged and discovery starts no provider or processing

### Requirement: Actual consumer adoption acknowledgement

Recorded input SHALL require a current running Hand-enabled compatible target and consumer-bound adoption ACK after source exclusion, reset and clock installation. Admission SHALL bind target, consumer, lease and timeline epochs. HTTP success, profile ACK and cached running status SHALL NOT imply adoption or Playing.

#### Scenario: Delayed acknowledgement from a previous consumer
- **WHEN** an adoption ACK arrives after consumer replacement or request cancellation
- **THEN** it grants no credit, cannot change source state and cannot display Playing

#### Scenario: Partial adoption fails
- **WHEN** adoption times out after the gate may have changed
- **THEN** recorded delivery is revoked, safe reset/fresh-return is requested and missing cleanup evidence stays visible rather than claiming realtime restoration

#### Scenario: Running input is empty or temporarily stalled
- **WHEN** an otherwise eligible running target has no currently detected hand
- **THEN** Play does not require a live pose or start hardware, while genuine target retirement still revokes eligibility

### Requirement: Exclusive activity and source ownership

One capture-or-playback activity SHALL own a resolved integration home at a time, and one admitted source SHALL own a target's input gate. Commands SHALL be owner-scoped and authenticated. A recorded lease SHALL NOT transfer implicitly across target, page, consumer or plugin replacement.

#### Scenario: Concurrent clients
- **WHEN** another client attempts capture or playback while an activity owns the home or target
- **THEN** it receives a conflict without taking over or mixing input

#### Scenario: Consumer reconnects
- **WHEN** the consumer reconnects with a new epoch
- **THEN** the former lease and its pending messages retire and replay requires a new explicit Play

### Requirement: Complete immutable raw input validation

Frames SHALL retain complete raw provider observations, optional native signals, capabilities, original clocks and sequence provenance without global adjustments. Validators SHALL copy and freeze accepted values and reject malformed, oversized, mixed-clock or wrong-epoch input. The first reader SHALL admit v2 provider-published panel-metre recordings, not relabel legacy formats.

#### Scenario: Empty or maximum-count observation
- **WHEN** a valid raw observation contains zero or up to 255 hands with aligned joints and scores
- **THEN** its full contents are represented without drawing-capacity truncation or manufactured support

#### Scenario: Caller changes its frame buffer
- **WHEN** a caller modifies a submitted frame after validation
- **THEN** the accepted input retains its original values

### Requirement: Ordered consumption credit

Recorded delivery SHALL be ordered, bounded and non-coalescing, with one unconsumed frame and a 2-MiB encoded-frame ceiling initially. Credit SHALL return only after the identified frame is consumed once by shared ingress. Duplicate exact sends SHALL not process twice; conflicting duplicates, gaps, stale epochs and excess-credit sends SHALL be refused.

#### Scenario: Consumer is slower than the recording
- **WHEN** the next due observation cannot be consumed on schedule
- **THEN** input time freezes visibly as Buffering, order is retained and clip wall duration stretches instead of dropping frames or bursting to catch up

#### Scenario: Uncertain send result
- **WHEN** a client loses a consumption result
- **THEN** state reconciliation or an exact bounded duplicate receipt proves consumption without a blind second application

#### Scenario: Pose slot is occupied
- **WHEN** Stop or source retirement occurs with an unconsumed frame
- **THEN** control bypasses the pose credit and promptly revokes staged input

### Requirement: Coordinated replay input clock

Core SHALL map original capture deltas into a fresh consumer-local virtual input clock used by processing, sampling, support ages, input loss and mesh source association. Original clocks SHALL remain separate provenance. Control deadlines, CPU allowances, heartbeats and transport/processor watchdogs SHALL retain monotonic wall time.

#### Scenario: Historical capture clocks
- **WHEN** a recording from an earlier process is played
- **THEN** historical absolute times do not fail live freshness admission or become current wall-clock time, and capture spacing, empty observations and genuine gaps remain meaningful

#### Scenario: Late mesh result while input time is frozen
- **WHEN** a mesh result exceeds its wall-clock dispatch-age allowance during Pause
- **THEN** it is refused rather than made fresh by the frozen input clock

#### Scenario: Equal capture timestamps
- **WHEN** distinct ordered publications have equal capture timestamps
- **THEN** both are consumed in order without inventing capture elapsed time or additional gesture debounce time

### Requirement: Acknowledged Pause and Resume

Pause SHALL freeze replay position and input time at an acknowledged consumption boundary, preserving the current drawn state without new prediction, support aging or interaction events. Resume SHALL exclude paused wall duration. Playback SHALL preserve a target's existing Pause flag, including on adoption and release.

#### Scenario: Long pause
- **WHEN** a target stays paused for a minute and then resumes
- **THEN** no recording interval is skipped, a staged future observation is not falsely consumed and wall-clock lifecycle checks remain active

#### Scenario: Play on a paused target
- **WHEN** the person presses Play while the compatible target is paused
- **THEN** adoption and warm-up complete without unpausing it or claiming advancing playback

### Requirement: Safe position and range transactions

Seek and range changes SHALL retire prior timeline work and perform an acknowledged reset before new frames. Ranges SHALL be half-open capture intervals within clip duration. Warm-up SHALL use only the preceding one-second causal prefix, at most 2,000 observations within five wall seconds, with outward events/drawing/mesh suppressed. A held gesture SHALL require neutral evidence before a new visible start.

#### Scenario: Seek during pinch and delayed mesh work
- **WHEN** position changes while a hand pinches and an old mesh result is pending
- **THEN** the hold cancels without click, old results cannot draw, no historical gesture callbacks fire and seeking into another held pinch cannot create a new drag

#### Scenario: Warm-up exceeds a bound
- **WHEN** the causal prefix cannot be processed within its count or time bound
- **THEN** the operation fails visibly and returns through safe reset rather than silently truncating history or reading future frames

#### Scenario: Range changes while paused
- **WHEN** a new valid In/Out range is committed during Pause
- **THEN** the current timeline resets at the clamped position, the preview updates after ACK and Pause remains set

### Requirement: Safe source switching and fresh realtime return

Source transitions SHALL cancel gestures, holds and pointer presses without clicks, clear temporal/filter/support/correction state and retire old skeleton/mesh associations. They SHALL preserve the target's current profile, selected processing/settings and scene. Realtime SHALL resume only from new post-release captures passing existing freshness checks, never a cached muted pose.

#### Scenario: Stop inside a held interaction
- **WHEN** transport Stop interrupts recorded dragging
- **THEN** it clears the recorded hold without activation, keeps the target running and awaits a new realtime capture without starting a device

#### Scenario: Old live packet arrives after release
- **WHEN** a live packet predates the release sequence/time watermark even if recently received
- **THEN** it cannot restore a held pose or draw, and the view stays Waiting until a qualifying fresh capture arrives

#### Scenario: Release while target is paused
- **WHEN** transport Stop completes while Pause is set
- **THEN** recorded drawing clears, Pause stays set and Resume requires a fresh post-Resume capture

### Requirement: Discontinuities cannot activate existing contacts

After adoption, source change, seek or range reset, activation SHALL require visible re-arming evidence per hand and target. Pinch/grab SHALL require neutral state before a later eligible closing edge. Existing poke/volume contacts SHALL require exit or front-side retraction before eligible later re-entry. Warm-up, missing/stale hands and repeated capture samples SHALL NOT arm contacts or generate activation.

#### Scenario: Open hand appears inside an activating volume
- **WHEN** the first visible pose after adoption, seek or range reset has enough overlapping points to engage a volume while pinch and grab are false
- **THEN** it generates no start, press, click or activation until a later valid visible observation fully exits the release envelope and an eligible subsequent observation re-enters to the normal engagement threshold

#### Scenario: Penetrating or modal poke at first visible pose
- **WHEN** a discontinuity places the fingertip touching, penetrating or behind a modal sheet
- **THEN** no poke activation occurs until valid visible front-side retraction relative to the unshifted physical surface and a later eligible approach/press, without arming merely from modal surface shifting or lateral escape behind it

#### Scenario: Hidden or repeated evidence
- **WHEN** warm-up is outside the target or rendering repeats an inside capture, briefly loses the hand or advances wall time
- **THEN** none of that clears the contact barrier or substitutes for a later valid visible exit/retraction observation

#### Scenario: Normal interaction after re-arming
- **WHEN** visible neutral/exit/retraction evidence is followed by eligible later pinch/grab closing or poke/volume re-entry
- **THEN** ordinary mapped-target thresholds, hysteresis, modal behavior and interaction events work without permanent contact suppression or pose mutation

#### Scenario: Realtime return or reused identity
- **WHEN** a source switch returns a fresh live hand inside a contact region or reuses a hand ID
- **THEN** it cannot inherit an armed contact or activate from that discontinuity and follows the same re-arm rule

### Requirement: Shared adapter conformance handoff

Both adapters SHALL use one versioned test-only trace/oracle bundle and deterministic clock/consumer-driving harness from published testing entries. Shared cases SHALL drive actual input/ACK processing and include contact re-arming across source/timeline discontinuities. Adapter bindings SHALL NOT replace shared expected traces or expose test control through production entry points.

#### Scenario: Hands and managed adapter run contact conformance
- **WHEN** either adapter runs the shared contact-rearm trace with volume overlap, open fingers and touching/penetrating/modal poke
- **THEN** the same oracle requires zero discontinuity activation and normal later interactions only after visible exit/retraction and eligible re-entry

#### Scenario: Clock or consumer scheduling differs by adapter
- **WHEN** an adapter binds the shared test-only harness to its transport and serialized consumer work
- **THEN** wall-time advancement alone cannot invent input consumption or ACKs and the same ordered state/event expectations apply without global clock replacement

### Requirement: Muted acquisition retains ownership

Recorded ownership SHALL mute live delivery before processing/mesh but retain acquisition, authenticated drain/ACK, clocks and health monitoring. Playback SHALL NOT release, restart or reconfigure the live provider. Replay health SHALL remain distinct from live viewport freshness; actual target retirement SHALL retire playback.

#### Scenario: Live publications continue during playback
- **WHEN** the real-time provider publishes while recorded input owns the gate
- **THEN** those publications are drained without entering shared input or mesh, and the same acquisition owner retains its lease

#### Scenario: Long healthy playback
- **WHEN** replay lasts longer than the ordinary live viewport liveness allowance
- **THEN** missing live viewport admissions alone do not stop the running target or open a replacement device

### Requirement: End and retirement are bounded and non-looping

Core SHALL stop at Out independently of a final plugin command, retire recorded delivery and await fresh realtime. Stop/release SHALL be idempotent and available during Pause, warm-up and buffering. No v1 adapter SHALL advertise looping. Owner or consumer loss SHALL revoke pending input and delayed acknowledgements/results.

#### Scenario: Out falls inside a gap
- **WHEN** the input clock reaches Out without another capture
- **THEN** playback ends at Out without an extra frame, held-pose extension, loop or target stop

#### Scenario: Plugin disappears during playback
- **WHEN** its owner retires or the bounded progress deadline expires
- **THEN** delivery is revoked and source cleanup does not depend on the drawer being visible

### Requirement: Honest playback availability

The single transport SHALL distinguish selection/format/range errors, activity conflicts, absent or Hand-disabled targets, unsupported consumers and admission/reset/delivery failures. Playing SHALL require the current consumer ACK. Optional mesh failure SHALL not prevent skeleton replay or be misrepresented as drawing success.

#### Scenario: Only an unsupported managed app runs
- **WHEN** the Hands-only delivery has a selected valid clip but a managed app is the running target
- **THEN** Play says playback is not available for that target yet instead of feeding a separate Hands view

#### Scenario: No running target
- **WHEN** a valid recording is selected without a compatible running consumer
- **THEN** Play directs the person to start Hands or an app with Hand input and starts nothing itself
