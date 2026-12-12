# input-capture-targets Specification

## Purpose

Provides passive, scoped identity/policy/lifecycle and source clock metadata for capturing input from an already-running target without granting acquisition or replay authority.

## Requirements

### Requirement: Authoritative scoped capture targets

Core SHALL publish bounded capture-target snapshots/subscriptions to the selected extension owner. Descriptors SHALL bind actual run/session epoch, header identity, enabled kinds, running state and acknowledged Pause with a monotonic transition time. Discovery SHALL NOT acquire devices, write defaults or register a replay consumer.

#### Scenario: Unsupported enabled kind
- **WHEN** an app enables an input kind without a capture adapter
- **THEN** its capture eligibility is unavailable rather than silently selecting a supported subset

#### Scenario: Target replacement
- **WHEN** a run/session ends or is replaced
- **THEN** its old descriptor retires and delayed capture controls cannot attach to the replacement

### Requirement: Original clock and source provenance

Capture metadata SHALL expose explicit source clock mapping/uncertainty and source/observation epochs while preserving original sample clocks. Launch metadata SHALL retain the resolved provider version or explicit unknown. Age/receipt time SHALL NOT substitute for a clock mapping.

#### Scenario: Fresh empty publication
- **WHEN** a valid source publishes zero hands with acceptable mapping/freshness
- **THEN** it qualifies as actual available input without inventing detected hands

#### Scenario: Invalid mapping
- **WHEN** clock mapping becomes unavailable, discontinuous or exceeds its uncertainty bound
- **THEN** capture refuses or ends honestly rather than assigning receipt-time offsets

### Requirement: Acknowledged Hands Pause

Standalone Hands Pause SHALL be bound to the authenticated owning page/session and acknowledged by the backend. Capture SHALL observe that acknowledged state independently of render frames. Existing app Pause SHALL retain its acknowledged lifecycle semantics.

#### Scenario: Another page attempts Pause
- **WHEN** a request lacks the current owning page/session authority
- **THEN** it cannot pause capture or alter the owner's session

#### Scenario: Long paused interval
- **WHEN** the current target pauses for sixty wall seconds and resumes
- **THEN** its recording active time remains frozen throughout and resumes without accumulating paused input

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

### Requirement: Observation readiness is not capture readiness

Sources SHALL expose registered observation availability independently of capture readiness. This delivery SHALL advertise applied controls as unsupported and captureReady:false, while allowing authenticated mapped observation of idle or active current sources. It SHALL NOT manufacture an initial application receipt, infer applied Pause from legacy echoes or enable digital clip capture. Consumer-applied controls SHALL be a separate delivery.

#### Scenario: Current idle producer
- **WHEN** a managed source has registered with valid clock mapping but no recent input
- **THEN** it is observable while its capture readiness remains false and applied controls remain unsupported

#### Scenario: Legacy Pause echo or fake initial receipt
- **WHEN** a native/HTTP echo or synthetic initial application receipt is presented
- **THEN** it cannot grant applied-control support or make this source eligible for clip capture

### Requirement: Bounded transient observation and provenance

Publication SHALL preserve original clocks, explicit mapping/uncertainty, source sequences and deterministic document delivery order. Every hop and subscription SHALL have finite event/text/state/count/byte limits and reserved control/terminal capacity. Overflow, gaps, discontinuities and retirement SHALL be explicit, not silently coalesced or truncated. No observer SHALL persist payloads, expose them in routine logs or spill them to disk.

#### Scenario: Slow subscriber and large text
- **WHEN** a subscriber falls behind or a publication exceeds an advertised byte/state limit
- **THEN** the affected handle or producer terminates with last-accepted and missing-sequence evidence while control/terminal delivery remains bounded and available

#### Scenario: Equal-time delivery and clock discontinuity
- **WHEN** several document events share a mapped time or their clock mapping becomes invalid
- **THEN** delivery ordinal preserves ties and invalid timing fails honestly rather than substituting arrival time
