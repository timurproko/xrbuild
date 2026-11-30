## MODIFIED Requirements

### Requirement: Preserve published signals and shared processing

Native and WebXR hand delivery SHALL enter the shared pipeline without changing ABI/wire structures or correction-off processing. Native optional gesture/palm evidence and capabilities SHALL remain available. With correction active, corrected joints SHALL govern computed pinch/grab without native overrides. Managed input policy SHALL prevent WebXR injecting hands when Hand is off or assigned to native, without input-semantics versions.

#### Scenario: Native gesture compatibility
- **WHEN** correction is off and a provider publishes native pinch, grab and palm capabilities
- **THEN** those signals reach the existing SDK processing with unchanged native-pinch/native-grab policy and no extra filtering

#### Scenario: Managed Hand disabled
- **WHEN** a managed application without Hand enters an XR session
- **THEN** WebXR hand observations do not bypass that input policy

#### Scenario: Corrected computed gestures
- **WHEN** active correction changes fingertip geometry while native pinch/grab flags disagree
- **THEN** pinch and grab use corrected adjusted capture joints with existing thresholds and capture-count debounce, and raw native evidence remains separately available
- **AND** repeated rendering cannot advance gesture debounce

### Requirement: Canonical wrist-relative hand adjustment

Each accepted frame SHALL receive geometry adjustment exactly once after provider panel conversion and optional correction, before gestures, interaction, pointer and drawing. For wrist w and point p, the result SHALL be w + s*(p-w) + offsetMm/1000. Identity defaults with correction off SHALL leave frames bit-identical. Provider rig correction SHALL NOT be repeated or changed. Correction SHALL operate before user size/offset and preserve the wrist.

#### Scenario: Scale before translation
- **WHEN** a hand with wrist [0.1,0.2,0.3] and fingertip [0.2,0.4,0.6] uses size 0.5 and offset [10,-20,30] mm
- **THEN** the wrist becomes [0.11,0.18,0.33] and fingertip becomes [0.16,0.28,0.48] metres within arithmetic precision, without origin-relative scaling or a second transform

#### Scenario: Two wrists
- **WHEN** two hands have different wrist positions
- **THEN** each scales about its own wrist and receives the same panel-space translation

#### Scenario: Identity native and WebXR
- **WHEN** correction is off and native or WebXR frames enter with zero offsets and size one
- **THEN** coordinates, optional fields, flags, scores, capabilities, IDs and timestamps remain bit-identical and existing gesture traces are unchanged

#### Scenario: Corrected size
- **WHEN** a corrected physical pose enters with a nonidentity user size and offset
- **THEN** correction has seen the unadjusted provider pose and corrected bone lengths scale uniformly once about the unchanged wrist before translation

### Requirement: Coherent optional provider geometry

Native pinch positions, grab position and palm origin SHALL retain the same wrist-relative user transform as joints; direction vectors SHALL remain unchanged. Unsupported geometry SHALL remain absent or unsupported. Native flags, scores, IDs, timestamps and capabilities SHALL remain unchanged as evidence. Correction-off gestures SHALL retain existing policy; correction-on interaction SHALL derive effective geometry from corrected joints, not inconsistent raw native markers.

#### Scenario: Full native geometry
- **WHEN** a capable provider supplies pinch positions, a grab position, palm origin and orientation vectors
- **THEN** native positions transform once with their hand's original wrist while orientation vectors and native pinch/grab flags remain unchanged as provider evidence

#### Scenario: Skeleton-only source
- **WHEN** a source lacks native gesture and palm capabilities
- **THEN** no optional capability is invented and existing derivation operates on the effective adjusted joints

#### Scenario: Corrected palm and markers
- **WHEN** correction is active and changes a finger or palm articulation
- **THEN** effective interaction geometry derives from corrected joints, degenerate derived geometry remains unavailable, and transformed raw native markers are not labelled corrected

## ADDED Requirements

### Requirement: Explicit canonical skeleton correction

One optional provider-independent correction stage SHALL process raw panel-metre capture joints before user adjustment and SDK input. It SHALL return current-capture corrected joints with matching hand identities and per-joint provenance, never gestures or mesh. Off SHALL preserve existing coordinates, filtering, gestures and interaction exactly, without loading correction code. Mesh SHALL fit a copy of the effective final sampled skeleton.

#### Scenario: Same provider-independent input
- **WHEN** equivalent raw skeletons and evidence arrive from two admitted providers with the same correction configuration
- **THEN** the same correction contract applies without provider-specific branches or changing the acquisition selection

#### Scenario: Disabled compatibility
- **WHEN** the same raw fixtures run with no correction field, None or correction disabled
- **THEN** joint values, optional native fields, filter/prediction behavior and gesture/pointer traces match the existing path exactly

#### Scenario: Mesh consumes corrected input
- **WHEN** correction is active and a mesh plugin is healthy, preparing or failed
- **THEN** SDK interaction uses the same corrected final skeleton in every case, and any mesh dispatch copies that skeleton without another correction or adjustment

### Requirement: Constraint-preserving corrected sampling

While correction is active, independent per-joint axis smoothing and extrapolation SHALL NOT modify corrected coordinates after the solve. Correction SHALL own any temporal stabilization. Computed gestures SHALL use corrected adjusted capture joints with existing thresholds and debounce. Sampling SHALL age evidence without claiming display-time prediction or extending existing freshness/grace policies.

#### Scenario: Rotation and display lead
- **WHEN** a fixed-length corrected fixture rotates and is sampled with a positive display lead
- **THEN** the final skeleton retains the corrected lengths times user size within arithmetic precision, without independent axis filtering or prediction stretching bones

#### Scenario: Off restores existing options
- **WHEN** correction is disabled after being active
- **THEN** the existing smoothing, prediction and native-gesture options resume only after the safe mode-transition reset

### Requirement: Distinct correction and acquisition provenance

Consumers SHALL distinguish original provider joints, corrected pre-adjustment joints, effective adjusted SDK input and final sample. Each corrected joint SHALL identify unchanged, constrained, inferred or held provenance separately from acquisition confidence/support/age. Correction SHALL NOT alter scores, refresh observation time, repair the hand-admission score gate or present residuals as measurement confidence. Existing rawKeypoints SHALL retain its pre-filter adjusted-input meaning.

#### Scenario: Unsupported inferred joint
- **WHEN** a zero-score joint receives an inferred or held corrected position in an otherwise admitted hand
- **THEN** its acquisition support remains false, its last observation continues ageing or stays unknown, and its correction provenance identifies inference or holding

#### Scenario: Raw name compatibility
- **WHEN** an application reads existing rawKeypoints while correction is active
- **THEN** it receives effective adjusted pre-filter input, while separately named provider and corrected snapshots expose the original and pre-adjustment corrected capture

#### Scenario: Unknown older producer
- **WHEN** a custom or older producer supplies no correction provenance
- **THEN** provenance is unknown rather than claiming that its joints were measured or corrected

### Requirement: Safe correction mode transitions

Correction activation, disabling, failure bypass and effective settings changes SHALL be generation-fenced geometry transitions. They SHALL release held interaction and pointer presses without a click, reset temporal/gesture state and retire associated mesh poses before new-mode input. Appearance-only changes and mesh failure SHALL NOT reset skeleton interaction.

#### Scenario: Correction fails during grab
- **WHEN** an active correction instance fails while a hand holds a control
- **THEN** the hold releases without a click and current raw input enters the reset legacy path, without stale corrected output or repeated automatic retries

#### Scenario: Appearance and mesh independence
- **WHEN** appearance changes or a mesh processor becomes unavailable while correction remains active
- **THEN** correction state and corrected skeleton interaction continue without cancellation caused by those changes
