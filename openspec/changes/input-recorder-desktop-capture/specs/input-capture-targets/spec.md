## ADDED Requirements

### Requirement: Authenticated delivered Desktop input producer

Core SHALL publish a bounded read-only producer for enabled mouse, keyboard and text input actually delivered to the current managed Desktop document. Authority SHALL bind the actual run, browser/main frame, document/source epoch, approved app surface and input policy. Native enqueue SHALL NOT prove delivery. Producer registration SHALL remain core-only; observing SHALL NOT record clips, acquire devices or grant replay authority.

#### Scenario: Real document delivery versus enqueue
- **WHEN** a native input send has no corresponding admitted document delivery
- **THEN** the producer publishes no delivered event merely because the send succeeded

#### Scenario: Retired or forged authority
- **WHEN** a page, extension, foreign frame, stale document or replaced run submits producer data or registration
- **THEN** it cannot create a producer or admit physical-input evidence for the current document

#### Scenario: Passive discovery and idle input
- **WHEN** a selected extension discovers or subscribes to an already registered idle producer
- **THEN** no app, device or recording starts and source liveness does not require recent digital events

#### Scenario: Navigation or renderer loss
- **WHEN** an approved document navigates, is replaced, changes child/policy or loses its renderer
- **THEN** old observations and control acknowledgements retire rather than transferring to the replacement

### Requirement: Delivered pointer and focus boundaries

The producer SHALL preserve delivered absolute movement, supported buttons, wheel values/units, pointer identity, modifiers and viewport/scale/mapping generation. It SHALL retain app focus, lost-capture and cancellation boundaries without inventing releases or recording input outside the focused app. Unsupported relative/pointer-lock modes SHALL be explicit. Focus loss SHALL NOT imply app Pause or require an invented explicit Resume.

#### Scenario: Buttons and wheel reach the app
- **WHEN** the app receives left, right, middle or extra-button transitions and horizontal or vertical wheel input
- **THEN** corresponding delivered evidence preserves button state, wheel units and the actual surface mapping

#### Scenario: Focus or capture is lost
- **WHEN** the app loses focus or pointer capture
- **THEN** an explicit boundary is published and outside-app input is excluded without a synthetic click, key-up or Pause

#### Scenario: Derived or unsupported movement
- **WHEN** a hand-emulated or replay pointer is dispatched, or the document enters an unsupported relative mode
- **THEN** derived/replay data cannot become physical evidence and unsupported coverage is unavailable rather than guessed

### Requirement: Delivered keyboard and text transaction evidence

The producer SHALL distinguish physical code/key/location/repeat/modifiers from delivered character, edit, paste and composition transactions. Each bounded transaction SHALL identify one authoritative route and resulting commit/cancel evidence; key or edit intent alone SHALL NOT count as committed typing. It SHALL NOT independently read clipboard contents, snapshot field values or claim text replay support.

#### Scenario: Ordinary typing and prevented edit
- **WHEN** trusted key delivery produces a browser edit, or the app prevents the editing intent
- **THEN** physical intent and resulting text are correlated without duplicate commits, and a prevented edit is not reported as inserted text

#### Scenario: Composition or delivered paste
- **WHEN** the app receives composition updates/commit/cancel or a paste's resulting edit
- **THEN** transaction evidence retains the delivered text, route and boundaries without an independent clipboard read

#### Scenario: Script-only or forged edit
- **WHEN** page code changes a field without admitted browser input or dispatches an untrusted edit event
- **THEN** it is not relabelled physical delivered typing or recovered by reading the field value

### Requirement: Secure-target classification without capture policy

Every keyboard/text publication and relevant focus state SHALL declare ordinary, secure or unknown target sensitivity. Password inputs SHALL be secure; opaque or unclassifiable sinks SHALL be unknown. Transactions SHALL conservatively retain secure/unknown evidence across target changes. Classification SHALL inspect security metadata, not field values or identifying DOM snapshots. This seam SHALL NOT implement clip refusal/redaction or silently change the future capture policy.

#### Scenario: Password input changes during composition
- **WHEN** a transaction begins at a password field and the target type or focus later changes
- **THEN** its associated key/text evidence remains marked secure through commit or cancellation

#### Scenario: Opaque target or custom secure control
- **WHEN** sensitivity cannot be established or a control declares itself secure
- **THEN** classification is unknown or secure respectively, never falsely ordinary or a claim that all secrets were detected

### Requirement: Consumer-applied Desktop control frontiers

Managed Desktop Pause/Resume SHALL publish uncertainty from intent and require actual consumer application bound to run, document, command and revision. Receipts SHALL carry monotonic application/frontier and delivered-sequence evidence; native/HTTP success SHALL NOT restore known state. Lost results SHALL reconcile without blind replay. A five-second wall deadline SHALL retire unverified observation authority, not stop the app or publish a clip.

#### Scenario: Lost Pause or Resume result
- **WHEN** either edge applies but its result is lost and reconciliation is held
- **THEN** state remains unverified until the exact current consumer result is established, and old results cannot confirm a newer command or document

#### Scenario: Paused rendering and deadline
- **WHEN** frames are paused or an applied acknowledgement remains unavailable for five monotonic wall seconds
- **THEN** controls remain serviceable and expiry makes the producer unavailable with an explicit reason without inventing application success

#### Scenario: Equality at the uncertain frontier
- **WHEN** an event timestamp equals the newly published half-open unverified frontier
- **THEN** sequence/time evidence does not classify it as before that frontier or authorize later backfill as verified active input

### Requirement: Bounded transient observation and provenance

Publication SHALL preserve original clocks, explicit mapping/uncertainty, source sequences and deterministic document delivery order. Every hop and subscription SHALL have finite event/text/state/count/byte limits and reserved control/terminal capacity. Overflow, gaps, discontinuities and retirement SHALL be explicit, not silently coalesced or truncated. No observer SHALL persist payloads, expose them in routine logs or spill them to disk.

#### Scenario: Slow subscriber and large text
- **WHEN** a subscriber falls behind or a publication exceeds an advertised byte/state limit
- **THEN** the affected handle or producer terminates with last-accepted and missing-sequence evidence while control/terminal delivery remains bounded and available

#### Scenario: Equal-time delivery and clock discontinuity
- **WHEN** several document events share a mapped time or their clock mapping becomes invalid
- **THEN** delivery ordinal preserves ties and invalid timing fails honestly rather than substituting arrival time
