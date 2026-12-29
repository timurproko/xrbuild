# hand-input Specification

## Purpose

Makes Hand a logical application input backed by one globally selected skeleton source, with explicit availability and simple normalization of historical input names.

## Requirements

### Requirement: Logical Hand input

The app Input selector SHALL show logical Hand alongside Mouse and Keyboard, not individual skeleton providers. A new Hand choice SHALL require an installed, enabled compatible source. A previously selected but incompatible Hand value SHALL stay selected as unavailable.

#### Scenario: Installed native source
- **WHEN** an enabled native skeleton provider is installed for a native application
- **THEN** Input offers Hand and does not offer that provider as a separate input kind

#### Scenario: No compatible source
- **WHEN** no installed enabled source supports the application's execution context
- **THEN** Hand is not offered as a new choice, but previously selected Hand remains selected as unavailable until corrected or supported again

### Requirement: Provider declaration and identity

Plugins and core SHALL register hand skeleton sources with stable owner-qualified identities and availability. Native sources SHALL retain the existing input ABI, coordinate semantics and wire layout. Compatible undeclared native input providers SHALL remain usable through legacy registration. Ownership conflicts SHALL NOT resolve by discovery order.

#### Scenario: Old binary with no new metadata
- **WHEN** a validated enabled native input provider has no explicit skeleton declaration
- **THEN** it remains usable under its actual owner and runtime identity without altering its published frames

#### Scenario: Conflicting owners
- **WHEN** a selected source has ambiguous or mismatched ownership
- **THEN** it is unavailable and another source is not substituted

### Requirement: One global selected source

Standalone Hands SHALL retain its workspace base choice. App operations SHALL resolve the current platform's Hands reference or applicable unset default and pin at most one source in the admitted operation. An unset source MAY use the unique installed, enabled, compatible real source; otherwise Hand requires a choice. Resolution SHALL NOT write Hands settings, and changes SHALL NOT switch live acquisition.

#### Scenario: Two logical-Hand applications
- **WHEN** two apps share a Hands library preset and the user saves a different source in that preset
- **THEN** both apps' next launches use that source, and an existing running app retains its original source

#### Scenario: Unique real source initially
- **WHEN** no source is set and exactly one real source is installed and enabled in the execution context
- **THEN** the launch pins that source in its snapshot before starting without saving it as a new Hands choice

#### Scenario: Zero or multiple real sources initially
- **WHEN** no source is set and zero or several real sources qualify
- **THEN** Hand requires an explicit choice and synthetic or replay sources are not automatically selected

#### Scenario: Adjustment after source Save
- **WHEN** a different source was saved during a managed run and the user applies adjustments
- **THEN** the current run receives the adjustments while retaining its original source and policy

### Requirement: Visible source failure without fallback

A missing, disabled, unconfigured, incompatible or failed selected source SHALL be identified as such. The system SHALL NOT replace it with another source or report it as running without runtime evidence. Hardware availability SHALL remain unknown until an explicit launch checks it.

#### Scenario: Selected source removed
- **WHEN** the saved source is missing while a synthetic source is installed
- **THEN** the launch reports the saved source as missing and does not start synthetic input

#### Scenario: No current detection
- **WHEN** a running source reports no hands in a frame
- **THEN** that alone does not remove the Hand choice or trigger a source switch

### Requirement: Consistent execution and package resolution

Managed native runs, Browser previews and packages SHALL resolve logical Hand before execution or dependency staging. Only one source SHALL feed logical Hand. A managed Run, including built and dev Browser preview, whose source cannot run SHALL start without Hand and log why once. Headset delivery SHALL retain its own WebXR input policy. Packages SHALL freeze a portable resolution without the author's workspace or panel at runtime.

#### Scenario: Native built and dev runs
- **WHEN** the same Hand-enabled app is launched in built and development modes
- **THEN** both receive the same selected concrete provider and effective provider settings

#### Scenario: Browser context mismatch
- **WHEN** a managed Browser built or dev Run requests Hand with a native-only tracker
- **THEN** the preview starts with Hand off and one log line naming the platform mismatch, with no native worker or substitute WebXR source

#### Scenario: WebXR source
- **WHEN** the selected browser source is WebXR
- **THEN** hand delivery uses the existing joint adapter only in an explicitly entered supported session

#### Scenario: Offline package
- **WHEN** a native package is built and the workspace selection subsequently changes
- **THEN** the package retains its checked concrete provider/configuration snapshot and runs without reading workspace preferences

### Requirement: Normalize all provider inputs to Hand

Saved concrete hand-provider inputs SHALL be read as logical Hand, including unknown names and arrays naming several providers. Historical names SHALL NOT select individual sources; the admitted Hands reference or applicable unset default supplies the source. Reads SHALL NOT rewrite manifests; the next applicable input Save SHALL preserve plugin configuration.

#### Scenario: Old application names another provider
- **WHEN** an application's saved input names a different provider from its resolved Hands reference or unset default
- **THEN** Run uses the resolved source and does not rewrite the app manifest to match it

#### Scenario: Several old names
- **WHEN** an input list names several concrete hand providers
- **THEN** they are represented as one Hand and at most one resolved source launches

#### Scenario: Next settings save
- **WHEN** inputs for an old application are explicitly saved
- **THEN** the new working values hold canonical logical inputs and the app's unrelated plugin configuration is retained

### Requirement: Preserve published signals and shared processing

Native and WebXR hand delivery SHALL enter the shared processing pipeline without changing existing ABI/wire structures or default processing behaviour. Native optional gesture/palm fields and capabilities SHALL remain available. Managed input policy SHALL prevent WebXR injecting hands when Hand is off or assigned to native, without input-semantics versions.

#### Scenario: Native gesture compatibility
- **WHEN** a provider publishes native pinch, grab and palm capabilities
- **THEN** those signals reach the existing SDK processing with unchanged native-pinch/native-grab policy and no extra filtering

#### Scenario: Managed Hand disabled
- **WHEN** a managed application without Hand enters an XR session
- **THEN** WebXR hand observations do not bypass that input policy

### Requirement: Managed apps show enabled hand input by default

Managed SDK apps, including newly created projects, SHALL attach standard hand visuals and enable the shared hand interaction pipeline without author-written hand attachment code. Visibility SHALL follow received hand data. An explicit SDK visual opt-out SHALL remain available without disabling interaction.

#### Scenario: Fresh Unsorted project
- **WHEN** Hand is enabled in a freshly created project and the selected fake provider delivers binary hand frames
- **THEN** its launch config selects that provider and the managed app shows SDK hands in its scene without manual attachment code

#### Scenario: Author hides the standard visual
- **WHEN** a managed app explicitly disables the standard hand visual
- **THEN** hand data and interaction remain available without attaching that visual

### Requirement: Development and replay sources are providers

Synthetic and replay sources SHALL be labelled sources in Hands rather than application input kinds or silent fallbacks. Existing replay recordings and configuration SHALL remain readable. A historical calibrated input name SHALL normalize to Hand, not an invented built-in provider.

#### Scenario: Synthetic source explicitly selected
- **WHEN** the user selects an installed synthetic source in Hands and launches logical Hand
- **THEN** only that source runs, labelled as synthetic

#### Scenario: Replay lacks a recording
- **WHEN** an installed replay source has no required recording configured
- **THEN** Hands reports configuration-required rather than running or substituting another source

### Requirement: Canonical wrist-relative hand adjustment

Each accepted provider frame SHALL receive geometry adjustment exactly once after provider panel conversion and before shared filtering, gestures, interaction, pointer and drawing. For each hand wrist w and point p, the result SHALL be w + s*(p-w) + offsetMm/1000. Identity defaults SHALL leave frames bit-identical. Provider rig correction SHALL NOT be repeated or changed.

#### Scenario: Scale before translation
- **WHEN** a hand with wrist [0.1,0.2,0.3] and fingertip [0.2,0.4,0.6] uses size 0.5 and offset [10,-20,30] mm
- **THEN** the wrist becomes [0.11,0.18,0.33] and fingertip becomes [0.16,0.28,0.48] metres within arithmetic precision, without origin-relative scaling or a second transform

#### Scenario: Two wrists
- **WHEN** two hands have different wrist positions
- **THEN** each scales about its own wrist and receives the same panel-space translation

#### Scenario: Identity native and WebXR
- **WHEN** native or WebXR frames enter with zero offsets and size one
- **THEN** coordinates, optional fields, flags, scores, capabilities, IDs and timestamps remain bit-identical and existing gesture traces are unchanged

### Requirement: Coherent optional provider geometry

Present native pinch positions, grab position and palm origin SHALL use the same wrist-relative transform as joints. Palm direction vectors SHALL remain unchanged. Unsupported optional geometry SHALL remain absent or retain its unsupported representation. Native gesture flags, confidence, IDs, timestamps and capability masks SHALL remain unchanged; derived gestures SHALL use adjusted geometry with existing thresholds and native-gesture policy.

#### Scenario: Full native geometry
- **WHEN** a capable provider supplies pinch positions, a grab position, palm origin and orientation vectors
- **THEN** positions transform once with their hand's original wrist while orientation vectors and native pinch/grab flags remain unchanged

#### Scenario: Skeleton-only source
- **WHEN** a source lacks native gesture and palm capabilities
- **THEN** no optional capability is invented and existing derivation operates on adjusted joints

### Requirement: Appearance cannot change interaction

Global appearance SHALL govern the standard SDK skeleton and its existing pinch-or-grab indicator only after geometry processing. Joint/bone visibility, thickness, colour, opacity and indicator settings SHALL NOT alter interaction coordinates, collision radii, gesture decisions or pointer events. The indicator SHALL remain at the thumb/index midpoint on pinch OR grab. Default drawing SHALL be unchanged.

#### Scenario: Appearance during held interaction
- **WHEN** only appearance changes while a hand holds a control
- **THEN** materials, visibility and visual diameters update without moving interaction points, resetting filters or cancelling that hold

#### Scenario: Grab indicator
- **WHEN** grabbing is true, pinching is false and the indicator is enabled
- **THEN** it appears at the existing thumb/index midpoint, not at a newly chosen native grab marker

#### Scenario: Visual opt-out
- **WHEN** an app uses createXrbApp with handVisual false
- **THEN** geometry adjustment still governs its hand input and interaction but the standard visual remains unattached

#### Scenario: Custom app drawing
- **WHEN** an app authors its own canvas, mesh or diagnostic visual
- **THEN** global appearance does not claim to restyle that drawing, and absent global overrides preserve explicit SDK constructor styles

### Requirement: Portable profile on every managed launch and build

Managed native/dev/browser apps and trusted Launcher destinations SHALL receive a validated versioned adjustment snapshot without app code or workspace-path discovery. Packages and publications SHALL freeze their build-time snapshot and require no panel at runtime. Managed Hand-off SHALL remain off. Existing bundles without the new SDK SHALL NOT be claimed to support adjustments without rebuilding.

#### Scenario: Built and dev launch
- **WHEN** a Hand-enabled app launches through either native or browser built/dev flow
- **THEN** its SDK uses the same saved adjustment snapshot and no raw-frame interaction occurs before initial profile readiness

#### Scenario: Native Launcher destination
- **WHEN** an active managed native host navigates through trusted Launcher links, nested links or resume
- **THEN** the destination retains that host's active adjustment snapshot and acquisition policy without resolving a second source or weakening URL trust

#### Scenario: Frozen package and publication
- **WHEN** desktop, headset or published browser output is built and workspace adjustments later change
- **THEN** that output retains its build-time profile offline, without local paths, live control credentials or a dependency on the author's panel

### Requirement: Ordered safe running profile Apply

A running managed app SHALL accept only validated full profile messages bound to its current run and a newer ordered revision. Geometry changes SHALL atomically release held interactions and pointer presses, clear old hand state and reset filters before new frames use the new transform. Appearance-only changes SHALL update drawing without those resets. Stale, duplicate, malformed, out-of-order or retired-run messages SHALL NOT change active state.

#### Scenario: Geometry Apply while holding
- **WHEN** the current run accepts a newer geometry profile while holding a control or pointer press
- **THEN** the hold is released without a synthetic click, filters and previous geometry are cleared, and subsequent provider frames use only the new transform

#### Scenario: Appearance-only and equivalent profile
- **WHEN** a newer profile changes only appearance or is geometrically equivalent
- **THEN** interaction continues without cancellation or filter reset

#### Scenario: Reordered and retired messages
- **WHEN** an older sequence, duplicate, wrong-run or invalid profile arrives after a valid Apply
- **THEN** it is ignored without reverting geometry, changing appearance or cancelling interaction

#### Scenario: Reconnect and disposal
- **WHEN** an active app reconnects or a disposed run's delayed message arrives
- **THEN** reconnect restores the newest current-run profile before hand use and disposed-run messages have no effect

### Requirement: Optional mesh leaves hand input unchanged
A selected mesh post-processor SHALL consume only a copy of the final processed skeleton and SHALL NOT change source data, native signals, filtering, gestures or interaction. Mesh availability SHALL NOT gate hand input or app launch. Existing provider ABI and wire layouts SHALL remain unchanged.

#### Scenario: Any selected skeleton provider
- **WHEN** the same canonical poses arrive from different selected providers
- **THEN** optional mesh processing uses the same final-pose contract without a provider-specific branch

#### Scenario: Mesh fails during a grab
- **WHEN** a mesh processor crashes or becomes late during an active grab
- **THEN** skeleton interaction continues unchanged, without releasing or restarting the grab because of mesh failure

### Requirement: Final sampled observation provenance
Final sampled hands SHALL expose optional copied per-joint acquisition confidence, observation support and age for geometry consumers. Scores SHALL retain provider meaning; unsupported or unknown evidence SHALL not become confident through smoothing or prediction. Age SHALL refer to the requested sample time on the mapped capture clock. Adding metadata SHALL not change coordinates, validity, gestures, native flags, filtering or provider ABI/wire layouts.

#### Scenario: Same input with optional geometry enabled
- **WHEN** the same partial-confidence hand sequence is processed with None, healthy, preparing or failed mesh processing
- **THEN** final coordinates, gestures, pointer events and held interactions remain identical, while capable mesh consumers can inspect aligned observation evidence

#### Scenario: Unsupported joint and prediction
- **WHEN** a previously supported joint now has zero confidence while other joints keep the hand valid
- **THEN** the current score/support identifies that lack of observation and the last supported observation ages rather than resetting to the prediction time

#### Scenario: Identity retirement
- **WHEN** a hand or consumer epoch is retired and its numeric hand ID is later reused
- **THEN** prior joint-support history is not assigned to the replacement hand

#### Scenario: Existing custom Hand producer
- **WHEN** older application code creates a Hand without the optional metadata
- **THEN** it remains source-compatible and existing interaction works, while new consumers identify observation evidence as unknown rather than fabricated

### Requirement: Explicit standalone constrained refinement
An explicitly invoked refinement library SHALL accept one raw 21-joint hand with provider scores, mapped capture time, identity and reset context plus previous state. It SHALL return a corrected 21-joint pose with aligned provenance, residuals and new state when available. It SHALL NOT mutate raw input, scores or previous state, enable itself in live input, or depend on devices, renderers or model assets.

#### Scenario: Repeatable isolated invocation
- **WHEN** identical frozen input and previous state are passed twice to the standalone library
- **THEN** both calls yield identical results without mutation, external state or future-frame access

#### Scenario: Existing live hand processing
- **WHEN** an application does not explicitly invoke the library
- **THEN** its existing input, filtering, native fields, gestures, recording and mesh behavior remain unchanged

### Requirement: Fixed hand anatomy and opposition
Refined joints SHALL obey fixed bone lengths and joint-specific angular limits by construction. Early reliable observations SHALL seed per-hand size and proportions; supported dimensions SHALL calibrate independently through robust multi-frame windows without requiring all joints. Active lengths SHALL remain fixed between accepted updates. Switchable wide hard bounds SHALL permit open, fist, pointing, pinch and full thumb opposition, without a typical-pose penalty.

#### Scenario: Stable supported calibration
- **WHEN** a sufficient supported window has stable measured dimensions
- **THEN** its accepted per-hand dimensions become fixed and subsequent noisy or unsupported measurements cannot change them outside an explicitly accepted update

#### Scenario: Unstable startup
- **WHEN** observations contain missing joints, inconsistent dimensions or isolated jumps
- **THEN** missing or inconsistent dimensions retain their previous fixed values while independently reliable dimensions can seed or calibrate; no single noisy sample permanently fixes anatomy

#### Scenario: Opposed thumb
- **WHEN** a supported thumb opposes across the palm toward finger pads within the model limits
- **THEN** refinement preserves that range without clipping it to a generic finger swing limit

#### Scenario: Limits comparison
- **WHEN** the same generated motion and fault fixtures run with hard limits enabled and disabled
- **THEN** quality and lag results are reported separately, with exact bones in both modes and no typical-pose penalty in either

#### Scenario: Partial reliable hand
- **WHEN** a hand repeatedly supports its palm and several bones but never all 21 joints simultaneously
- **THEN** those observed dimensions can personalize independently, while unsupported dimensions cannot learn from imputed or zero-score coordinates

#### Scenario: Early size and proportions
- **WHEN** the first reliable frames describe a hand with a longer palm and different finger proportions from the fallback template
- **THEN** an early multi-frame seed reflects those measured dimensions rather than retaining a uniformly scaled small template until full-hand support arrives

### Requirement: Causal robust skeleton fitting
Refinement SHALL fit current measurements robustly under anatomical constraints using provider scores, estimated scalar noise, current geometric consistency, tracking prediction and support age. It SHALL use bounded causal motion prediction and age-weakened priors without future frames or a delay buffer. Prediction disagreement SHALL NOT alone disqualify recovery evidence. Unsupported coordinates SHALL NOT become trusted measurements.

#### Scenario: Confident fingertip teleport
- **WHEN** a fingertip teleports for one capture while its neighbors and palm remain coherent
- **THEN** its geometric inconsistency reduces its influence and the corrected pose retains exact bone lengths

#### Scenario: Garbage unsupported coordinate
- **WHEN** a joint has zero score and arbitrary coordinates while other joints support the hand
- **THEN** those arbitrary coordinates have no fitting or calibration influence and do not refresh that joint's support time

#### Scenario: Fast coherent motion
- **WHEN** a fully supported hand translates, rotates or articulates quickly with coherent bone lengths
- **THEN** the library tracks current motion without treating the whole movement as isolated joint corruption or adding a frame buffer

### Requirement: Switchable aligned shape consistency
Refinement SHALL name its switchable previous local-configuration penalty articulation continuity, retaining shape consistency as a deprecated option alias. It SHALL remain distinct from the independently switchable predicted-pose prior, weaken as support ages, and never penalize rigid palm motion or pull toward typical articulation. On/off comparisons SHALL measure articulation error and lag; the term SHALL NOT be described as stabilizing fixed dimensions.

#### Scenario: Rigid motion preserves shape
- **WHEN** an unchanged articulation undergoes a supported rigid turn and translation
- **THEN** the articulation-continuity term does not resist that motion

#### Scenario: Independent prior ablation
- **WHEN** articulation continuity or the predicted-pose prior is disabled independently
- **THEN** the disabled term has no fitting influence while exact bone lengths and provider evidence remain unchanged

#### Scenario: Compatibility alias
- **WHEN** a caller uses either the legacy option or the new articulation-continuity option alone
- **THEN** equivalent settings produce equivalent fits and the documented precedence resolves supplying both

#### Scenario: Continuity ablation
- **WHEN** clean fast articulation, reversal and stop traces run with continuity enabled and disabled
- **THEN** capture-time lag and overshoot are reported independently of bone-length exactness and whole-hand motion

### Requirement: Refinement provenance and bounded lifetime
Each available joint SHALL carry observed, corrected or held provenance, separate from provider score, and a residual in metres against a finite raw position or explicit unknown otherwise. Held or rejected evidence SHALL NOT refresh support age. State SHALL reset on identity, handedness, source, epoch or geometry changes and bounded loss of support. No pose SHALL be held beyond the caller's grace deadline or the library's 400-ms ceiling.

#### Scenario: Corrected and held joints
- **WHEN** valid measured points are substantially moved by the fit and another joint lacks usable evidence
- **THEN** moved supported joints are marked corrected, unsupported imputed joints are marked held, and provider scores are unchanged

#### Scenario: Grace expiry
- **WHEN** the hand lacks sufficient support through the caller's configured grace deadline
- **THEN** the library returns explicit unavailability with no reusable held pose or old calibration state

#### Scenario: Context retirement
- **WHEN** the same numeric hand id arrives with a different side, source, epoch or geometry revision
- **THEN** previous pose, velocities, support history and calibrated anatomy are not transferred into the replacement context

#### Scenario: Repeated or backwards capture
- **WHEN** a frame repeats or predates the last accepted capture time within one context
- **THEN** it cannot advance prediction, support history, calibration or the grace deadline

### Requirement: Synthetic refinement quality and cost evidence
Deterministic tests SHALL cover model-generated open, fist, pinch, pointing and fast-turn motion, noise, fingertip teleport, dropped joints, zero-score garbage and one-frame jumps. They SHALL assert exact bone lengths, improved truth error on corrupted sequences, bounded clean-motion lag and correct provenance. An isolated runner SHALL report per-hand per-frame CPU timing separately from correctness assertions.

#### Scenario: Reproducible fault regression
- **WHEN** seeded faults are applied to known forward-kinematic motion
- **THEN** every corrected bone matches the active length within floating-point tolerance and corrupted-sequence truth error is lower than raw error

#### Scenario: Clean fast motion acceptance
- **WHEN** clean generated motion at 30 and 60 Hz turns rapidly and articulates
- **THEN** output truth error is bounded and measured lag remains below one capture interval

#### Scenario: CPU runner
- **WHEN** the isolated runner processes warmed single-hand motion
- **THEN** it reports sample count, environment, mean and percentile milliseconds per hand per frame, distinguishing startup/calibration from steady state

### Requirement: Published correction capture contract

The runtime SHALL publish an immutable correction capture contract separately from provider ABI/wire and live SDK ingress. Capture data SHALL include 21 panel-metre joints, original acquisition evidence and mapped/provider clocks with source/epoch/sequence and generation tokens. Validation SHALL reject malformed data and return owned deeply immutable copies without altering provider buffers.

#### Scenario: Raw source mutation
- **WHEN** a caller validates a capture then mutates its original joint/evidence arrays
- **THEN** the checked capture retains the original values and neither its nested joints nor its evidence can be mutated

#### Scenario: Unsupported or unknown evidence
- **WHEN** capture evidence contains zero support or explicitly unknown confidence/timing
- **THEN** those facts remain distinct from coordinates and no confident observation or refreshed time is invented

#### Scenario: Complete admitted frame
- **WHEN** a capture contains up to 255 unique hands or a genuine empty hand set
- **THEN** the contract represents that complete set without truncating it to drawing capacity

### Requirement: Checked correction capture output

Capture-output validation SHALL require matching source/generation tokens, hand identities/order/count, 21 finite joints, unchanged capture wrist and per-joint unchanged/constrained/inferred/held provenance. It SHALL reject evidence/gesture edits and malformed or future held references, copy/freeze accepted data and compute displacement independently. Residuals SHALL remain diagnostics, not acquisition confidence.

#### Scenario: Wrong capture result
- **WHEN** output has a stale token, changed wrist/identity/count, invalid joints or incomplete provenance
- **THEN** validation fails without modifying the checked input

#### Scenario: Held joint
- **WHEN** a held corrected coordinate identifies an earlier supporting capture
- **THEN** its reference is retained separately from original acquisition evidence and consumer-computed displacement

### Requirement: Correction temporal ownership interface

Correction modules SHALL declare `owns-smoothing`, `pre-filter` or, for core modules only, `post-filter`. The first SHALL supply constrained capture smoothing and display prediction, with SDK axis smoothing/prediction skipped. The second SHALL clean capture joints before SDK filtering/prediction, followed by fixed-length restoration. The third runs on the final joints. The soft callback-plus-validation allowance SHALL remain 2 ms and SHALL NOT be described as preemptive.

#### Scenario: Plugin owns temporal behavior
- **WHEN** an explicitly selected owns-smoothing module processes a capture and is sampled for display
- **THEN** its validated temporal pose is used without SDK axis filtering or prediction and without advancing capture gesture debounce on sampling

#### Scenario: Capture-only refiner
- **WHEN** the built-in Smoothing, which replaced the capture-only refiner, is registered for live use
- **THEN** it is clearly experimental and declares owns-smoothing, supplying its own smoothing and display prediction

#### Scenario: Existing runtime use
- **WHEN** correction is Off or no correction has been selected
- **THEN** no correction callback or capture copy runs and existing filtering, prediction, gestures and native signals remain exactly unchanged

#### Scenario: Display lead for an owns-smoothing sample
- **WHEN** the page samples an owns-smoothing module for a frame that lights the panel 69 ms after its draw
- **THEN** the module's sample request carries a 69 ms display lead beside the sample time, which already includes it

### Requirement: Recovery independent of tracking rejection
When reliable current geometry persistently disagrees with the accepted prediction, capture refinement SHALL compare normal tracking with a measurement-initialized recovery using weaker temporal regularization. Both candidates SHALL use the same current eligible measurements and measurement-based score for selection. Prediction disagreement alone SHALL NOT exclude recovery evidence. Output SHALL remain finite and anatomically feasible.

#### Scenario: Wrong accepted finger followed by clean observations
- **WHEN** a valid but incorrect accepted finger pose is followed by fully supported exact-model observations
- **THEN** the affected joints recover within 2 mm of the clean geometry within 100 ms, without discarding the unaffected fingers' state

#### Scenario: Wrong palm and several wrong fingers
- **WHEN** reliable current anchors and finger geometry disagree with the previous accepted whole-hand configuration
- **THEN** current geometry can initialize and win a whole-hand recovery without relearning anatomy

#### Scenario: Isolated jump versus coherent rigid motion
- **WHEN** equivalent large displacements affect either one joint or the entire coherent hand
- **THEN** the isolated jump is treated as local inconsistency while coherent motion remains eligible to move the palm and hand

### Requirement: Selective recovery resets stale motion
Recovery SHALL reinitialize only affected fingers when palm support is reliable and disagreement is local. Accepted recovery SHALL clear stale velocity for recovered parameters without resetting unrelated identity, accepted anatomy or support history. Whole-hand recovery SHALL clear stale rigid and affected articulation velocities.

#### Scenario: Finger recovery with stale velocity
- **WHEN** one finger recovers while other fingers and the palm remain correctly tracked
- **THEN** that finger's old velocity cannot pull the next capture back toward the wrong pose and unaffected motion history is retained

### Requirement: Unsupported articulation follows the supported palm
Within its existing grace deadline, an unsupported articulation SHALL retain its last accepted supported local angles and move through the current supported palm transform. Unsupported angular velocity SHALL decay with elapsed capture time, not frame count, and SHALL NOT move held articulation indefinitely. Loss SHALL NOT refresh accepted-support time or extend a deadline. Unknown support time SHALL remain unknown.

#### Scenario: Finger missing during rigid palm motion
- **WHEN** finger measurements disappear while supported palm anchors translate and rotate
- **THEN** the missing articulation's local angles remain held, world joints follow the palm, velocity decays and observation age increases

#### Scenario: Staggered support loss
- **WHEN** a finger loses support before the palm loses support
- **THEN** later palm loss cannot restart that finger's grace deadline and no pose is reused beyond whole-hand expiry

#### Scenario: Irregular capture cadence
- **WHEN** equal elapsed unsupported time is split into different capture intervals with dropped samples
- **THEN** angular decay, support age and grace expiry agree within numerical tolerance rather than depending on frame count

### Requirement: Monotonic bounded solver outcomes
Refinement SHALL accept a tentative solver update only when it is finite, feasible and improves the actual objective; otherwise it SHALL retain the accepted state and increase damping. Exhausting a bounded solver work allowance SHALL return the best accepted valid pose with explicit budget-exhausted status and termination diagnostics, not imply runtime failure or return uncorrected input.

#### Scenario: Rejected tentative update
- **WHEN** a tentative numerical step worsens the objective or cannot produce a finite feasible candidate
- **THEN** the prior accepted pose remains unchanged, rejection is diagnosed and damping increases within bounded retries

#### Scenario: Budget exhausted after an accepted step
- **WHEN** the solver reaches its work limit before convergence
- **THEN** it returns the lowest-cost accepted pose, exact active bone lengths, finite coordinates and a budget-exhausted status distinct from convergence

#### Scenario: No iterative work available
- **WHEN** a supported capture is processed with a zero iterative-work allowance
- **THEN** the valid initial accepted candidate is returned with explicit budget exhaustion rather than an unreliable raw-pose substitution

### Requirement: Insufficient support is not solver failure
An available result lacking sufficient current measurements SHALL explicitly identify held or predicted output and insufficient-measurement status separately from budget exhaustion. Cold insufficient support SHALL return labeled unavailability; existing support loss and grace expiry SHALL remain bounded. Invalid input and runtime exceptions SHALL NOT be relabeled as successful measurement-supported fits.

#### Scenario: Warm unsupported capture
- **WHEN** current measurements cannot support a fit but a previously supported pose remains within grace
- **THEN** the result identifies insufficient measurements, holds supported history without refreshing its age and does not masquerade as converged observation support

#### Scenario: Cold or expired unsupported capture
- **WHEN** no reusable supported history exists or its original grace deadline has expired
- **THEN** output is unavailable with an explicit reason and no reusable expired pose

### Requirement: Interpretable per-joint refinement evidence
Each available refined joint SHALL expose separate provider score, positive scalar estimated noise in metres, geometric consistency flags, robust influence weight and nullable elapsed time since last accepted support. Scores SHALL retain provider meaning. Robust weight and fit residual SHALL NOT be presented as observation confidence; a fitted joint SHALL remain distinguishable from measurement-supported evidence.

#### Scenario: High score but inconsistent geometry
- **WHEN** a high-score joint has a geometrically inconsistent jump
- **THEN** diagnostics preserve its score, identify geometric rejection separately and do not refresh support from its fitted position

#### Scenario: Invalid or missing measurement
- **WHEN** a measurement is missing, nonfinite or zero-score
- **THEN** it contributes no measurement term, its arbitrary coordinates cannot influence the fit and its accepted-support age is not reset

### Requirement: Noise-normalized robust measurements
Refinement SHALL normalize each eligible joint's residual by a bounded causal scalar noise estimate before robust loss. Noise estimation SHALL use accepted supported history, exclude invalid/rejected data and avoid learning coherent rigid motion as noise. A fixed 8 mm robust-knee baseline SHALL remain available for identical-input comparison. Full covariance SHALL NOT be required.

#### Scenario: Distinct joint noise scales
- **WHEN** supported joints have reproducibly different injected noise levels
- **THEN** their scalar estimates and normalized residuals reflect that difference with finite bounds and interpretable robust weights

#### Scenario: Fixed baseline comparison
- **WHEN** the same recording and fault schedules run in fixed and estimated-noise modes
- **THEN** both settings and results remain separately identified without altering input scores or benchmark references

### Requirement: Scale-fixed rotation and palm conditioning
Palm registration SHALL keep active anatomy scale fixed and reject insufficient or nearly collinear support without rejecting a normal planar palm. Temporal rotation errors SHALL use shortest relative rotations with angular scaling separate from translation scaling, never subtraction of Euler angles mixed with metres. Recovery SHALL NOT recalibrate accepted anatomy.

#### Scenario: Near-collinear supported anchors
- **WHEN** valid palm correspondences approach a line under small perturbations
- **THEN** the result reports insufficient orientation support and uses bounded holding or unavailability instead of an arbitrary orientation flip

#### Scenario: Planar palm at different anatomy sizes
- **WHEN** noncollinear coplanar palm correspondences undergo a proper rigid transform
- **THEN** registration remains valid at supported anatomy sizes without introducing a fitted scale

#### Scenario: Equivalent quaternion signs and rotation wrap
- **WHEN** equivalent rotations use opposite quaternion signs or cross an angular wrap boundary
- **THEN** the temporal rotation residual remains equivalent and bounded rather than introducing a discontinuity

### Requirement: Comparable capture-refinement evidence
The offline stability comparison SHALL support an explicit refiner variant, retaining immutable raw inputs, identities, scores and capture clocks. Both existing recordings and identical injected faults SHALL report before/after recovery, still jitter, display-reference lag error, bone variation, angle jumps and per-hand per-frame runtime against the unchanged SDK column. Missing coverage SHALL remain explicit; fixed lengths SHALL NOT imply physical tracking accuracy.

#### Scenario: Identical replay and fault schedules
- **WHEN** raw, SDK, original-refiner and hardened-refiner configurations run on either existing recording
- **THEN** reports identify exact revisions, settings, fixture hashes, schedules, sample coverage and all requested quality/cost metrics without mixing configurations' state

#### Scenario: Capture-only versus SDK composition
- **WHEN** a refiner is evaluated alone and before the existing SDK
- **THEN** the columns distinguish capture correction from SDK display filtering and disclose that independent SDK coordinate filtering can undo exact bones

#### Scenario: Gesture and display ownership remain separate
- **WHEN** this capture-only module is delivered
- **THEN** the report explicitly defers display prediction/smoothing, gesture-event behavior and plugin failure fallback rather than claiming those integrations are supplied

### Requirement: Provider-convention palmward flexion
Positive finger flexion SHALL curl toward the palm on both labelled hands in panel coordinates, preserving provider labels and chirality. Bilateral convention evidence SHALL include provider-authored geometry and coordinate/adapter contracts, not only the refiner's own generated poses.

#### Scenario: Mirrored provider hands
- **WHEN** provider-convention left and right hands with independently authored palmward curls are refined with angular limits enabled
- **THEN** curled finger flexion is positive and inside its limits on both hands, and output bends toward the anatomically correct palm side without swapping labels

### Requirement: Visible anatomy acceptance
Every accepted anatomy seed or calibration update SHALL identify its capture time, revision, changed dimensions, old/new values and evidence count in diagnostics. A pose SHALL have exact lengths for its active anatomy; lack of an accepted update SHALL leave those lengths unchanged. Provider confidence and observation support SHALL remain separate from calibration status.

#### Scenario: Accepted partial update
- **WHEN** a subset of dimensions passes its multi-frame gate
- **THEN** diagnostics identify that subset and the accepted revision, unchanged dimensions retain their lengths, and the same frame's output uses the newly accepted anatomy

#### Scenario: Rejected frame and reset
- **WHEN** a noisy or unsupported sample fails the gate, or the source/identity context is replaced
- **THEN** rejection does not silently change active dimensions and replacement does not inherit the previous context's calibration history

### Requirement: Persistent anatomy recovery without foreshortening shrink
Previously calibrated dimensions SHALL be re-estimable only through sustained mutually consistent admitted observations, with per-dimension cooldown and bounded steps. Brief faults and unsupported or rejected calibration observations SHALL NOT contribute. Better-supported, less-foreshortened evidence SHALL be preferred without template proportions; shorter views SHALL NOT erase a longer good-support dimension. Updates SHALL reset affected priors and velocities.

#### Scenario: Stable startup mis-sizing
- **WHEN** a calibrated dimension persistently disagrees with supported coherent measurements
- **THEN** a sustained accepted window can produce a bounded diagnosed update after cooldown, with exact unchanged lengths before acceptance

#### Scenario: Shorter foreshortened view
- **WHEN** a bone already measured longer under robust good support appears shorter for a sustained view
- **THEN** the shorter observations cannot shrink the active length below that protected measurement

#### Scenario: Brief and rejected faults
- **WHEN** isolated jumps, translated digits, brief corruption or unsupported coordinates arrive
- **THEN** rejected observations do not enter calibration evidence and brief intervals cannot trigger a new anatomy acceptance

### Requirement: Provider-reference refinement evidence
Provider-derived regressions SHALL complement model-generated tests with both existing recordings and both synthetic-provider hands. They SHALL bound clean still-frame distance by joint group and assert positive feasible flexion on independently authored bilateral curls. Matched before/after benchmark columns SHALL retain current SDK defaults and report reference distances, jitter, bone variation, angle jumps, fault recovery, cost and coverage without claiming physical ground truth.

#### Scenario: Recorded clean still frames
- **WHEN** eligible clean still frames from each existing recording are replayed causally
- **THEN** wrist, finger bases, thumb, proximal joints, distal joints and fingertips each satisfy documented provider-distance bounds with explicit sample counts and startup/calibration treatment

#### Scenario: Matched comparative publication
- **WHEN** updated refiner results are published
- **THEN** all/still capture-reference distances and the existing stability, fault and cost metrics show exact before/after revisions against unchanged SDK settings, including missing outputs, calibration transitions and every remaining regression

### Requirement: Explicit standalone bone stabilization
An explicitly invoked capture-only stabilizer SHALL process one provider hand with immutable input and explicit per-hand state. It SHALL preserve scores, identity and clocks, return finite corrected joints with diagnostics or explicit unavailability, and require no device or model. It SHALL NOT activate live correction, impose joint limits, fit an articulated model, smooth general coordinates or predict display-time poses.

#### Scenario: Pure repeated invocation
- **WHEN** identical frozen raw input and previous state are processed twice
- **THEN** results and next state are identical and neither caller-owned object changes

#### Scenario: Existing application path
- **WHEN** an application does not explicitly invoke the standalone stabilizer
- **THEN** its input, SDK filtering, native signals, gestures, recordings and mesh behavior remain unchanged

### Requirement: Direction-preserving finger segments and provider roots
Available stabilized poses SHALL preserve the capture wrist and healthy measured roots exactly, retaining provider palm geometry and thumb-root articulation. The fifteen learned finger segments SHALL have fixed active lengths and preserve gated measured directions. The five wrist-to-root spokes SHALL remain explicitly unstabilized. Displacement and length-update bounds SHALL be diagnosed without asserting unchanged fingertips.

#### Scenario: Fully supported finger
- **WHEN** a supported finger has three valid directions and learned active lengths
- **THEN** outward reconstruction starts at its exact provider root, every segment matches its active length within numerical tolerance and the tip displacement equals the sum of the three directed length changes

#### Scenario: Root and fingertip constraints conflict
- **WHEN** replacing measured lengths changes the forward-chain tip position
- **THEN** diagnostics expose tip, midpoint and aperture displacement rather than pinning the tip, translating the palm or silently violating exact lengths

#### Scenario: Whole-hand bone report
- **WHEN** bone variation is summarized
- **THEN** the original twenty edges and separate fifteen-segment and five-spoke subsets are reported without claiming that the whole palm has fixed lengths

### Requirement: Persistent robust segment calibration
Each hand's segment lengths SHALL learn independently from admitted supported raw endpoint pairs, with bounded persistent windows, robust central estimates, diagnosed bounded updates and cooldown. Held, nonfinite, zero-score and rejected observations SHALL have no learning influence. Mature shrink SHALL require persistent improved-quality evidence and protected longer-view checks, retaining its original authorization across bounded continuation steps.

#### Scenario: Partial reliable hand
- **WHEN** some fingers provide sufficient stable endpoint evidence while another finger is unsupported
- **THEN** the supported dimensions can learn without requiring a fully supported hand or importing model proportions

#### Scenario: Noisy or corrupt length observations
- **WHEN** brief faults, unsupported garbage or an upper noise tail enters the raw stream
- **THEN** those samples cannot independently authorize an active-length update and lengths remain unchanged between diagnosed events

#### Scenario: Multi-step re-estimation
- **WHEN** a persistent authorized target requires more than one bounded update
- **THEN** fresh evidence and cooldown remain necessary while the original shrink baseline and pending target survive without a new quality-gain requirement or final-step deadband lockup

#### Scenario: Accepted anatomy event
- **WHEN** a length changes
- **THEN** its bone, capture time, revision, old, target and new length, inlier span/count and evidence quality are inspectable independently of acquisition support time

### Requirement: Local outlier gating without whole-hand speed rejection
The stabilizer SHALL gate unsupported, nonfinite and neighbour-inconsistent isolated jumps before learning or reconstructing directions. Reliable coherent rigid hand motion SHALL remain eligible regardless of absolute speed. Rejected positive-score evidence SHALL preserve its score and remain distinct from accepted support. Persistent geometrically consistent articulation SHALL be able to recover from a hold without prediction lockout.

#### Scenario: Finite zero-score garbage
- **WHEN** one unsupported joint changes from clean coordinates to an arbitrary finite garbage point
- **THEN** the stabilizer's geometry and calibration remain independent of that garbage and the original score remains unchanged

#### Scenario: Nonfinite standalone input
- **WHEN** a joint is nonfinite at the standalone boundary
- **THEN** it is treated as unsupported with unknown raw residual rather than weakening the finite-joint capture contract

#### Scenario: Isolated jump and rigid motion
- **WHEN** equivalent displacement affects either one joint with stable neighbours or the whole supported rigid hand
- **THEN** the isolated inconsistency is gated while coherent hand motion passes without a global speed cap

#### Scenario: Plausible sustained articulation
- **WHEN** previously rejected positive-score observations persist with valid incident geometry
- **THEN** bounded persistence can restore admission without changing acquisition scores or admitting zero-score points

### Requirement: Palm-local holding and bounded availability
Held guides SHALL retain their last accepted palm-local positions or directions and original support references, following currently supported palm motion without velocity extrapolation. Each joint's original grace deadline SHALL remain independent and at most 400 ms. Missing history, expired required support or an unsupported capture wrist SHALL yield explicit unavailability rather than fabricated evidence or a changed wrist.

#### Scenario: Finger loss during palm motion
- **WHEN** a joint loses support while the palm translates and rotates reliably
- **THEN** its held guide follows the current palm, its observation age increases and it cannot refresh calibration or support time

#### Scenario: Staggered loss and expiry
- **WHEN** finger support is lost before palm support
- **THEN** later palm loss cannot restart the finger deadline and no expired pose is reused

#### Scenario: Wrist cannot be replaced
- **WHEN** the current wrist is unsupported, nonfinite or diagnosed as an isolated corrupt anchor
- **THEN** output is unavailable instead of replacing the wrist or shifting the remaining hand to match it

### Requirement: Independent state and compatible correction provenance
State SHALL reset on hand identity, side, source, epoch and geometry changes and bounded support loss. Stale captures SHALL NOT advance it. Available joints SHALL distinguish exact current observations, corrections and historical holds, with finite-raw residuals or explicit unknowns. Capture conversion SHALL preserve tokens and wrist and map into existing unchanged, constrained, inferred and held provenance without supplying a complete temporal plugin.

#### Scenario: Numeric identity reused
- **WHEN** an existing numeric hand ID arrives under a new source, epoch, side or geometry context
- **THEN** old calibration, palm orientation, support references and pending updates are not reused

#### Scenario: Duplicate capture
- **WHEN** capture time repeats or moves backwards
- **THEN** it cannot advance learning, support age, motion state or a hold deadline

#### Scenario: Held dependency in a supported descendant
- **WHEN** a current supported joint's reconstructed position depends on an earlier held guide
- **THEN** output identifies that inferred dependency separately from its unchanged provider acquisition score and does not present it as a new independent observation

#### Scenario: Checked capture conversion
- **WHEN** a fully finite available standalone result is converted into the published correction capture output
- **THEN** existing output validation accepts matching identity, unchanged wrist and genuine historical held references without enabling process or sample callbacks

### Requirement: SDK-relative stabilization experiment evidence
The offline benchmark SHALL compare raw, unchanged SDK defaults, standalone stabilization and stabilization followed by SDK defaults on both existing recordings and identical fault schedules. Reports SHALL retain coverage and all failures against predeclared distance, jitter, variation, angle, fault, pinch and cost targets. Provider-reference distance SHALL NOT be described as physical accuracy or display-distance error as time latency.

#### Scenario: Matched clean and injected replays
- **WHEN** either fixture runs through the four primary columns
- **THEN** results identify revisions, settings, hashes, schedules, raw-denominator coverage, all/still capture RMS and P95, display error, still jitter, per-bone variation, angle jumps, fault peaks/recovery and elapsed cost

#### Scenario: Corrected support cannot hide distance
- **WHEN** the stabilizer holds or rejects a provider-supported joint
- **THEN** original supported finite reference coordinates remain eligible for distance scoring and any unavailable output remains missing coverage rather than zero error

#### Scenario: Revision-aware length evidence
- **WHEN** a bone update or SDK coordinate filter changes a measured length
- **THEN** reports distinguish unchanged-revision standalone exactness, update-spanning variation, uncorrected palm spokes and SDK-composed variation

#### Scenario: Failed experimental target
- **WHEN** either recording misses a declared acceptance threshold
- **THEN** the failed cells and known limitations remain published without relaxing thresholds, suppressing fixtures or promoting the kernel to a live-ready correction plugin

### Requirement: Shared immutable corrected ingress

Explicitly enabled correction SHALL run synchronously once per admitted capture before user size/offset and shared SDK input. It SHALL preserve complete hand identity/order/count, provider scores, native fields and clocks, retaining immutable raw input. Invalid raw hands SHALL NOT become admissible through correction. Empty/stale input SHALL retain existing clearing and grace behavior.

#### Scenario: Corrected capture with nonidentity transform
- **WHEN** a module returns a valid corrected capture under nonidentity user size/offset
- **THEN** corrected joints receive the user transform once, provider data remains unchanged and Hands and managed apps consume the same effective skeleton

#### Scenario: Repeated capture and render
- **WHEN** a capture is repeated or sampled for several renders
- **THEN** it is not processed twice and samples do not create new acquisition evidence or advance gesture debounce

#### Scenario: Complete hand set
- **WHEN** more hands arrive than standard drawing supports
- **THEN** correction retains the complete admitted set rather than silently truncating it to drawing capacity

#### Scenario: Empty or stale source
- **WHEN** hands disappear or source freshness expires
- **THEN** correction cannot resurrect old poses or extend existing support/grace deadlines

### Requirement: Fixed lengths after SDK temporal processing

Pre-filter samples SHALL preserve the module's current accepted capture bone lengths, scaled once by user size, after SDK smoothing and prediction. Restoration SHALL follow filtered bone directions without moving the sampled wrist or adding observations. Degenerate directions SHALL use a finite accepted direction, not produce nonfinite geometry.

#### Scenario: Articulating filtered hand
- **WHEN** capture orientations vary while the module's bone lengths stay fixed and SDK filters/prediction are active
- **THEN** final sampled bone lengths match those accepted lengths within floating-point tolerance and existing gesture decisions still use capture joints

#### Scenario: Coincident filtered joints
- **WHEN** a filtered bone direction has zero length
- **THEN** restoration uses a finite accepted direction and retains the required length without changing acquisition scores

### Requirement: Corrected computed gestures with held-start guards

Computed pinch/grab SHALL use corrected adjusted capture joints with existing capture-count debounce and thresholds. Held provenance on joints required by a computed gesture SHALL prevent that gesture from starting or accumulating start debounce from held evidence alone. Existing native pinch/grab policy and flags SHALL keep their meaning. Sampling SHALL NOT synthesize gesture captures.

#### Scenario: Held fingertip near the thumb
- **WHEN** a held fingertip would satisfy computed pinch entry over repeated captures
- **THEN** it cannot initiate pinch, and fresh eligible captures must satisfy normal debounce before pinch can start

#### Scenario: Held finger closes the hand
- **WHEN** held joints required by curl classification would satisfy computed grab entry
- **THEN** they cannot initiate computed grab or accumulate its start count

#### Scenario: Native gesture signal
- **WHEN** provider native gestures are enabled by the existing SDK policy
- **THEN** their flags retain existing semantics independently of the computed-gesture held guard

### Requirement: Correction reset and safe mode boundaries

Correction and downstream temporal/gesture state SHALL retire on source, epoch, clock discontinuity, identity/handedness retirement, geometry, correction configuration, failure, Stop and disposal boundaries. Reused IDs SHALL NOT inherit prior support/anatomy. Mode transitions SHALL release held interactions without click and fence old mesh poses. Appearance-only edits SHALL NOT reset correction.

#### Scenario: Identity reused after retirement
- **WHEN** a new hand reuses a retired numeric ID or changes handedness
- **THEN** no previous correction anatomy, held reference or support history transfers into that hand

#### Scenario: Correction changes during a hold
- **WHEN** correction is enabled, disabled, replaced or bypassed during interaction
- **THEN** old holds release without click before the new mode admits input, and old samples/mesh cannot attach to it

#### Scenario: Appearance changes
- **WHEN** only skeleton appearance changes
- **THEN** correction state, filters and active holds continue unchanged

### Requirement: Distinct correction outcomes and latched bypass

Solver budget exhaustion SHALL use the best accepted valid result; insufficient measurements SHALL identify bounded held output or explicit unavailability. Throws, returned soft overruns, asynchronous or invalid results SHALL instead bypass the entire capture to current raw input. Three consecutive execution/validation failures SHALL latch correction off until explicit Retry, configuration change or a new run, with existing-style status.

#### Scenario: Solver work limit
- **WHEN** a solver returns a valid best accepted pose labelled budget-exhausted within the runtime allowance
- **THEN** that pose is used and is not counted as an execution failure

#### Scenario: Insufficient measurements
- **WHEN** a module returns an insufficient-measurement held result within grace
- **THEN** held provenance and original support age remain explicit without failure counting or confidence inflation

#### Scenario: Cold insufficient measurements
- **WHEN** insufficient measurements have no valid reusable history
- **THEN** unavailability is labelled separately from module failure and no synthetic supported result is invented

#### Scenario: Exception or invalid output
- **WHEN** a callback throws, returns late, returns a Promise or supplies invalid output
- **THEN** the complete frame uses current raw input, old correction state is retired and the execution-failure count advances

#### Scenario: Repeated callback failure
- **WHEN** three consecutive execution or validation failures occur
- **THEN** no more module callbacks run until an explicit recovery boundary, raw input continues and saved selection remains intact

### Requirement: Exact gate-only capture correction
An explicitly invoked gate-only corrector SHALL preserve each admitted provider joint coordinate bit-identically and all provider scores, identities and clocks unchanged. It SHALL NOT apply learned lengths, anatomical reconstruction, model fitting, smoothing or prediction. Supported descendants of a held joint SHALL remain exact current observations unless independently rejected.

#### Scenario: Supported finite provider geometry
- **WHEN** a provider joint is supported and finite and is not an isolated geometric jump
- **THEN** its output coordinates are bit-identical to input even if its measured bone length varies or a neighbouring joint is held

#### Scenario: Pure repeated invocation
- **WHEN** identical immutable input and prior state are supplied twice
- **THEN** output and next state are identical without modifying caller-owned data or acquisition scores

### Requirement: Gate-only local fault admission
Gate-only correction SHALL reject unsupported or nonfinite joints and isolated jumps unconfirmed by chain neighbours and the palm. It SHALL reuse shared gating rather than duplicate it. Reliable coherent whole-hand motion SHALL never be gated by absolute displacement or speed. Any recent provider-geometry reference SHALL influence detection only, never output coordinates.

#### Scenario: High-score isolated fingertip teleport
- **WHEN** a positive-score fingertip jumps while its chain neighbours and palm remain coherent
- **THEN** its admission is rejected separately from its untouched provider score

#### Scenario: Coherent rigid motion
- **WHEN** supported whole-hand translation and rotation produce large coordinate displacements
- **THEN** all otherwise admitted joints pass through exactly without global speed rejection

#### Scenario: Unsupported arbitrary coordinates
- **WHEN** a zero-score or nonfinite joint replaces a previously supported measurement
- **THEN** arbitrary coordinates do not affect admission history or become current observation evidence

### Requirement: Gate-only bounded palm-local holds
Rejected joints SHALL hold their last admitted palm-local position through supported palm motion without extrapolation, using independent original support deadlines and the existing grace bound of at most 400 ms. Available joints SHALL identify observed or held provenance and genuine support references. Recovery SHALL release holds; cold missing history, expired required support or an unsupported wrist SHALL yield explicit unavailability.

#### Scenario: Palm moves while one finger joint is absent
- **WHEN** a joint loses support and the palm moves within that joint's grace period
- **THEN** only that joint's held position follows the palm, its support age increases and supported neighbours remain unchanged

#### Scenario: Recovery and expiry
- **WHEN** rejected evidence becomes admissible or its independent deadline expires
- **THEN** recovery returns the exact current provider point, while expiry returns explicit unavailability rather than extending a hold or fabricating fresh support

#### Scenario: Retired or stale capture context
- **WHEN** identity, side, source, epoch, geometry or configuration changes, or a stale capture arrives
- **THEN** retired history is not reused and stale input cannot refresh evidence or deadlines

### Requirement: Gate-only pre-filter ownership
The gate-only module SHALL declare pre-filter ownership, leaving subsequent smoothing and prediction to today's SDK. Until the shared ingress registration hook is merged into the default branch it SHALL remain self-contained and benchmark-only, with remaining registration documented. Registration SHALL use that hook rather than introduce another ingress path, change defaults or claim plugin-owned temporal processing.

#### Scenario: Ingress hook is not on the default branch
- **WHEN** the gate-only experiment is delivered before the reviewed hook is merged
- **THEN** offline composition is available without live activation, new preset controls or changes to SDK defaults

#### Scenario: Shared hook is available
- **WHEN** registration is implemented after the hook reaches the default branch
- **THEN** the module declares pre-filter behavior through the shared hook with its established reset and provenance contract

### Requirement: Visible clean gate audit
Clean replay SHALL report gated joint-frames over all eligible input joint-frames, unavailable coverage and exact-pass-through checks for every admitted joint. Every gated event on the clean rig recording SHALL identify original sequence, time, hand, joint and reason. The known ring-finger motion at capture sequence 4802 SHALL be inspected explicitly without substituting a replay-local counter for source identity.

#### Scenario: Real articulation resembles a fault
- **WHEN** clean ring-finger motion at sequence 4802 or any other clean motion is gated
- **THEN** its reason and effect remain visible as a possible false gate rather than being hidden by aggregate quality or corrected support

### Requirement: Gate-only SDK-relative benchmark acceptance
Both existing recordings SHALL compare raw, unchanged SDK defaults, gate-only and gate-only followed by SDK defaults on identical clean input and all thirteen existing fault schedules. Reports SHALL retain coverage, every failed target and explicit pass/fail for exactness, gated fraction, capture/display distance, still jitter, angle jumps, pinch, fault peaks/recovery and P95 cost. Missing output SHALL NOT count as zero error.

#### Scenario: Complete matched experiment
- **WHEN** the gate-only benchmark runs
- **THEN** reports identify exact revision, fixture hashes, settings, schedules, denominators, all/still joint-group distances, matched angle coverage, thumb-index aperture error and warmed per-input-hand cost

#### Scenario: Acceptance target fails
- **WHEN** quality exceeds its predeclared SDK-relative margin, pinch aperture P95 exceeds SDK by 0.5 mm, or P95 cost reaches 0.1 ms per hand
- **THEN** the failure is published without loosening thresholds, suppressing fixtures, modifying SDK defaults or presenting provider-reference distance as physical accuracy

### Requirement: Per-platform Hand availability

The panel, Run and delivery SHALL compute Hand availability from the same declared source facts for the relevant platform. Managed Run SHALL leave out a Hand source that cannot run and log why once. Of the other operations, only a non-Headset Publish with an otherwise resolved native-only source MAY project browser Hand Off and log the mismatch once. Neither SHALL substitute a source or modify saved intent.

#### Scenario: Shared answer for every caller
- **WHEN** panel inventory, Run and delivery ask whether Hand is available for the same execution context
- **THEN** they receive the same availability, provider identity and reason from the shared rule, without treating a Publish projection as a valid managed Run

#### Scenario: Panel offers Hand per platform
- **WHEN** a saved Hand selection's source does not support the app's current Run platform
- **THEN** Run's Input does not list Hands, the selection stays saved for a platform that runs it, and a fresh compatible choice can be made without replacing the saved preset

#### Scenario: Managed Run without an available source
- **WHEN** a managed native Run or Browser preview has Hand selected and its source is missing, disabled, not chosen or runs on another platform only
- **THEN** the app starts without Hand and its log names the reason once, with no error dialog and no substitute source, while a deleted Hands preset still refuses

#### Scenario: Incompatible non-Headset publication
- **WHEN** a non-Headset app is published with Hand selected and a resolved tracker whose only problem is that it supports native execution but not Browser
- **THEN** the publisher stages and serves Hand Off and logs the mismatch once, without starting a native worker, choosing WebXR, changing publication identity or rewriting the saved input or reference

#### Scenario: Missing reference is not a Publish mismatch
- **WHEN** a non-Headset Publish cannot resolve an explicit applicable Hands reference or the saved source is missing or disabled
- **THEN** the operation reports that failure rather than treating it as a native-only source or choosing a fallback

### Requirement: Headset builds receive WebXR hands by default

An app built for the headset SHALL resolve Hand to the core WebXR hands source, whatever its Input list and Hands preset name, unless its headset setting turns hands off. Its WebXR session SHALL request hand tracking as an optional feature. The Hands preset chosen in the headset's Hands tab SHALL supply the page's hand profile (appearance, drawing and correction) in Dev server, Publish and Build, while the source stays WebXR. Resolving it SHALL NOT change the workspace Hands choice.

#### Scenario: Fresh app built for the headset
- **WHEN** a new app whose inputs are only Mouse is packaged or published for the headset
- **THEN** its page uses WebXR hands and its session requests the optional hand-tracking feature

#### Scenario: Hands preset names a desktop tracker
- **WHEN** a headset app is built while the Hands preset selects a native-only provider
- **THEN** the build uses WebXR hands, reports no skipped Hand notice and leaves the Hands preset unchanged

#### Scenario: Author turns hands off
- **WHEN** a headset app's headset setting turns hands off
- **THEN** its page runs without Hand and its session does not request hand tracking

#### Scenario: Host target unchanged
- **WHEN** an app with the host target and inputs of only Mouse is previewed, run or packaged
- **THEN** Hand stays off exactly as before

### Requirement: Tracked hands point at far controls when the hand ray is on

When a headset app turns the hand ray on, the runtime SHALL make each tracked WebXR hand with a target ray pose a ray
pointer of source `hand-ray`: its ray hovers controls, a pinch presses and drags Buttons, Switches, Segmented, Slider
and Dial handles, and opening the pinch releases. With the hand ray off, hands SHALL have no ray pointer.

#### Scenario: Off by default
- **WHEN** a headset app that does not turn the hand ray on runs a session with tracked hands
- **THEN** no hand ray pointer exists and hands reach controls only by direct poke, pinch and grab

#### Scenario: Pinch clicks a far Button
- **WHEN** the hand ray is on and a hand's ray points at a Button out of reach and the hand pinches and opens
- **THEN** the Button emits `click` with source `hand-ray`

#### Scenario: Pinch drags a far Slider
- **WHEN** the hand ray is on and a hand pinches with its ray on a Slider handle and moves the ray along the track
- **THEN** the Slider follows the ray and stops when the pinch opens

#### Scenario: A lost hand ends its hold
- **WHEN** a hand whose ray holds a target stops being tracked or is replaced by a controller
- **THEN** the hold ends with reason `lost` and its ray and cursor disappear

#### Scenario: Grab targets stay direct
- **WHEN** a hand pinches with its ray on a grab or volume target
- **THEN** the ray does not take it

### Requirement: Direct touch takes precedence over the hand ray

A hand's ray SHALL be off while its index fingertip or pinch point is within 0.10 m of an enabled control, or while
the hand hovers or holds one directly, and SHALL return only after 0.15 s beyond 0.13 m. Only a pinch that starts with
the ray on SHALL press through it; a hold so taken SHALL last until the pinch opens.

#### Scenario: Finger near a control
- **WHEN** the hand ray is on and the index fingertip comes within 0.10 m of a Button and pokes it
- **THEN** the hand's ray and cursor are hidden, the Button clicks with a hand source, and no `hand-ray` event occurs

#### Scenario: Hysteresis at the edge
- **WHEN** a hand whose ray was switched off by nearness moves to 0.12 m from the nearest control
- **THEN** the ray stays off, and it returns once the hand has stayed beyond 0.13 m for 0.15 s

#### Scenario: Pinch begun near does not press through the ray
- **WHEN** a hand pinches with its ray off near a control and moves away beyond 0.13 m while still pinching
- **THEN** the ray returns without pressing anything until a new pinch starts

#### Scenario: A ray drag survives coming near
- **WHEN** a hand drags a Slider with its ray and moves within 0.10 m of another control while still pinching
- **THEN** the drag continues and the hand takes no other control directly until the pinch opens

### Requirement: A pointing hand shows a ray and a hit cursor

While a hand's ray is on, the runtime SHALL draw the same simple line and hit cursor as for a controller, ending at
the hit point or at the fixed length. A hand ray that is off, lost or untracked SHALL show neither.

#### Scenario: Ray ends on the hit
- **WHEN** a pointing hand's ray meets a Button
- **THEN** its line ends at the hit point and its cursor shows there

#### Scenario: Suppressed ray is hidden
- **WHEN** a hand's ray is switched off because the hand is near a control
- **THEN** its line and cursor are hidden

### Requirement: Pinch and grab edges survive low render frame rates

Hand input SHALL count each hand's pinch and grab starts and ends as they are decided and expose the counts on every sampled hand. The Interactor and the pointer SHALL act on the starts and ends since their own previous frame, not on a comparison of the current flag with the previous frame's. The correction engine and its settings SHALL NOT change.

#### Scenario: Pinch shorter than the render interval
- **WHEN** a pinch starts and ends in 33 ms between two render frames 66 ms apart
- **THEN** the Interactor and the pointer each see exactly one start and one end

#### Scenario: Render frame rate at or above the hand rate
- **WHEN** each render frame sees at most one pinch or grab change
- **THEN** the Interactor and the pointer start and end exactly as they did before the counts existed

#### Scenario: Hand identity reused or counts absent
- **WHEN** a hand identity is reused after loss, or a hand carries no counts
- **THEN** counts keep increasing for the reused identity, and hands without counts fall back to comparing flags

### Requirement: Page frame rate yields to tracking

The native host SHALL try a lower page limit only for sustained, busy inference below the tracking target on a running input, using measured page cadence and its ladder down to the render target. It SHALL judge a cut on a 3 s window, retain it only for meaningful hand timing benefit that stays at or above the input's baseline tracking fps, prefer more visual frames at equivalent hand timing, log changes and keep presenting every vsync with current eye poses.

#### Scenario: Heavy page slows the tracker
- **WHEN** tracking runs at 27 fps with 30 ms inference at 60 fps for a sustained interval
- **THEN** the host tries 45 fps and only keeps a lower limit if it improves hand timing

#### Scenario: Slow but live
- **WHEN** a tracker delivers 8 results per second at 120 ms each with a fast page
- **THEN** the host tries a lower limit, while a stalled or 1 fps tracker does not trigger a cut

#### Scenario: Two inputs
- **WHEN** one input is busy at 27 fps and another is healthy at 30 fps
- **THEN** the busy input can trigger a trial on its own and the comparison considers both inputs

#### Scenario: Idle GPU
- **WHEN** tracking runs at 57-62 fps with 8 ms inference
- **THEN** the page stays at 60 fps and nothing is logged

#### Scenario: Camera limited, not GPU limited
- **WHEN** a 30 fps camera gives 30 fps tracking with 8 ms inference
- **THEN** the page rate does not change

#### Scenario: Busy green tracking
- **WHEN** a page draws at 60 fps and tracking is steady at 45 or 49 fps with inference taking more than 10 ms, under the default 45 fps tracking target
- **THEN** no reduction starts, including after an isolated dip

#### Scenario: No effective reduction
- **WHEN** the page already draws at or below the render target, no fresh page rate is available or a provider has failed
- **THEN** that condition does not initiate a reduction

#### Scenario: Page is slower than its limit
- **WHEN** the page draws 32 fps against a 60 fps limit under sustained tracking pressure
- **THEN** the first trial skips 45 fps and tests 30 fps, restoring the prior limit if hand timing does not improve

#### Scenario: Green tracking is unreachable
- **WHEN** lower limits improve sustained hand timing but none reaches the tracking target
- **THEN** the host favors the best measured hand timing, keeping the render target if it helps and undoing a reduction that does not

#### Scenario: Baseline before the first cut
- **WHEN** tracking is busy and below the target from the start of a run
- **THEN** the host first measures the input's tracking fps over a clean 3 s window at the full page rate, and only then tries a cut

#### Scenario: Cut ends below the baseline
- **WHEN** a trial cut's 3 s window ends more than 1 fps below the baseline
- **THEN** the host restores the previous limit even if a shorter reading looked better

### Requirement: Page frame rate recovers when the tracker has headroom

The host SHALL probe one higher level after sustained recovery without a fixed inference-duration ceiling, undo harmful probes promptly, and back off repeated failures. With no inference results for 3 s it SHALL return to 60 fps.

#### Scenario: Load goes away
- **WHEN** inference falls to 8 ms after a step down and tracking recovers
- **THEN** the page limit rises one level at a time back to 60 fps if tracking holds

#### Scenario: Tracker gone
- **WHEN** a lowered page rate is in force and the tracker stops delivering results for 3 s
- **THEN** the page rate returns to 60 fps

#### Scenario: Green with longer inferences
- **WHEN** a previously overloaded tracker recovers to a steady 59 Hz at 13.5 ms per inference
- **THEN** the host retries higher limits up to 60 fps without waiting for the mean to drop to 10 ms

#### Scenario: Higher limit hurts hands
- **WHEN** a recovery probe causes sustained tracking deterioration
- **THEN** the previous useful limit returns and repeated failures increase the interval between probes

### Requirement: The frame-rate governor can be turned off

The host SHALL leave the page at its configured rate and SHALL NOT request timing for the governor when off. At launch `--frame-governor` wins over `frameGovernor` in the config or its `plugins.desktop` block. A live desktop override SHALL apply only to that run and reset governor history without restarting the page, providers or opt-in timeline.

#### Scenario: Governor off
- **WHEN** the host starts with `--frame-governor=off` and tracking is slow
- **THEN** the page stays at 60 fps and the Session card shows the governor as off

#### Scenario: Governor off beside the hand timeline
- **WHEN** the host starts with the governor off and the hand timeline opted in
- **THEN** the timeline still receives timing and the page rate is not changed

#### Scenario: Packaged app
- **WHEN** the saved setting is off and the app is built or exported with any display
- **THEN** the packaged host config keeps `frameGovernor: false`, and keeps the saved render target, tracking target and rate step

#### Scenario: Turn Adaptive FPS off
- **WHEN** the person turns Sync render with tracking, formerly Adaptive FPS, off in Render for an idle desktop app
- **THEN** the app's saved `general.frameGovernor` is false and its next run starts with the governor off

#### Scenario: Turn off and back on while running
- **WHEN** a managed desktop host receives Off while capped and subsequently On
- **THEN** Off immediately restores the normal 60 fps limit and On uses fresh timings, including when launched Off

### Requirement: Readers count each pinch once

A reader of a hand's edge counts SHALL start from the counts the hand has when the reader first sees it, so only a pinch or grab still held counts as a start. It SHALL press once for each pinch that opened and closed since its previous frame, and drop a pinch it could not press for.

#### Scenario: Hand lost and found again
- **WHEN** a hand that pinched earlier is lost for longer than the tracking grace period and returns with the same identity, open
- **THEN** the Interactor and the pointer press nothing

#### Scenario: Pinch during a seek's warm-up
- **WHEN** a seek reconstructs a pinch in its warm-up window and the first reader frame after the seek is the first visible frame, with the hand open
- **THEN** the Interactor and the pointer press nothing

#### Scenario: Two quick pinches between two render frames
- **WHEN** a hand pinches and releases twice between two render frames over a target and a panel
- **THEN** the Interactor ends and engages the target twice, and the pointer sends two press and release pairs with two clicks

#### Scenario: Pinch made away from every control
- **WHEN** a hand pinches away from every target and the panel, then moves over one with the hand open
- **THEN** nothing is pressed

### Requirement: Post-filter correction runs on the final joints

A `post-filter` correction module SHALL run per hand at capture after the SDK filter, or after Smoothing when Smoothing owns smoothing, and again on the joints of every display sample. Computed gestures, the SDK's raw keypoints and meshes SHALL read the constrained joints. Prediction velocity SHALL use the previous unconstrained joints. Display samples SHALL not advance gesture debounce.

#### Scenario: Gestures read constrained joints
- **WHEN** Constraints is on and a hand is captured
- **THEN** the hand's raw keypoints equal the solver's output for the incoming raw keypoints

#### Scenario: Every shown frame
- **WHEN** a hand is sampled for display with a post-filter module on
- **THEN** the module's sample call receives the joints about to be shown and its output is what is shown

### Requirement: Joint frames follow the shown joints

The ingress SHALL expose the post-filter layer's newest 21 joint rotations for a hand, refreshed at capture and at every shown sample, and SHALL expose none while the layer is off, latched or leaves that hand as measured (unknown side or unmeasured palm); any other unsolved joint carries the palm frame, and a straight finger's knuckle frame matches the wrist frame on both hands.

#### Scenario: Shown sample
- **WHEN** the layer returns rotations for a shown sample
- **THEN** the ingress exposes those rotations, not the previous capture's

#### Scenario: Layer off or hand left as measured
- **WHEN** the layer is removed, latched off, or leaves a hand as measured (unknown side or unmeasured palm)
- **THEN** the ingress exposes no rotations for that hand, and the `Hand` an app reads is unchanged

### Requirement: Default hand filter keeps the skeleton's shape

The default hand filter SHALL smooth and predict the palm as one rigid frame and every joint relative to that frame, so the displayed skeleton does not change shape between frames more than the tracked hand does because of filtering. It SHALL NOT add lag at speed or change pinch and grab timing, and a fingertip held still while the palm moves SHALL stay still.

#### Scenario: Fast wrist movement
- **WHEN** the rig recording is replayed with the default filter and its wrist moves at 0.25 to 0.4 m/s
- **THEN** the 95th percentile of per-frame skeleton shape change is below 0.9 times the previous per-coordinate default's and within 1.3 times the unfiltered stream's

#### Scenario: Lag at speed
- **WHEN** the same replay is measured at wrist speeds above 0.25 m/s
- **THEN** the displayed wrist and index tip trail the recorded ones by no more than 1 mm more than the previous per-coordinate default

#### Scenario: Gestures
- **WHEN** the rig recording is replayed with the previous and the new default
- **THEN** every pinch and grab start and end happens on the same frame

### Requirement: Skeleton layers share one allowance and run in the listed order

Correction layers SHALL run in the order the stack lists them. With Constraints first, Constraints SHALL solve each capture and Smoothing SHALL work on the solved joints and give the final ones. Each frame's capture and each display sample SHALL give all layers together one 2 ms allowance, spent in run order; a layer that would exceed what remains SHALL fall back to its existing failure behaviour for that frame instead of delaying the frame.

#### Scenario: Smoothing listed first
- **WHEN** a stack lists Smoothing before Constraints
- **THEN** the corrected joints equal Smoothing's output passed through Constraints

#### Scenario: Constraints listed first
- **WHEN** a stack lists Constraints before Smoothing
- **THEN** Smoothing works on each capture as Constraints solved it, and the corrected joints are Smoothing's output

#### Scenario: Shared allowance
- **WHEN** each of two layers alone fits within 2 ms but together they do not
- **THEN** the later layer in the order is bypassed for that frame and the frame is delivered on time

#### Scenario: Order changed while running
- **WHEN** the order of two running layers changes
- **THEN** both layers keep running, tracked hands restart once, and the following frames run in the new order

#### Scenario: Joint rotations for the viewer
- **WHEN** both layers run with Constraints last and the viewer asks for a comparison
- **THEN** the comparison carries each joint's rotation from Constraints and the joints Smoothing produced, while the hand an app receives carries neither

#### Scenario: No joint rotations with Smoothing last
- **WHEN** both layers run with Constraints first
- **THEN** neither the viewer comparison nor hand mesh plugins receive joint rotations, because Smoothing gives the final joints

### Requirement: The governor has a render target, a tracking target and a rate step

The host SHALL take a render target (`frameGovernorMinFps`, 20 to 60, default 30), a tracking target (`frameGovernorTargetHz`, 20 to 60, default 45) and a rate step (`frameGovernorStepFps`, 5 to 15, default 15) from its config's top level or `plugins.desktop` block, which wins. A target above 58 SHALL count as reached at 58 fps. The ladder SHALL step down from 60 fps by the step, ending at the render target. A live desktop change SHALL last for that run and restart at 60 fps.

#### Scenario: Default render target
- **WHEN** no tuning is set and a busy tracker stays below 45 fps while each cut helps it
- **THEN** the page limit goes from 60 to 45 to 30 fps and stops at 30 fps

#### Scenario: Render target on a rung
- **WHEN** the render target is 45 fps and tracking stays slow
- **THEN** the page limit only moves between 60 and 45 fps

#### Scenario: Render target between rungs
- **WHEN** the render target is 40 fps and tracking stays slow
- **THEN** the page limit goes from 60 to 45 to 40 fps and stops at 40 fps

#### Scenario: A smaller rate step cuts gently
- **WHEN** the rate step is 5 fps, the render target is 45 fps and each cut helps a slow tracker
- **THEN** the page limit goes from 60 to 55 to 50 to 45 fps, where the default step goes from 60 straight to 45 fps

#### Scenario: A lower tracking target keeps frames
- **WHEN** the tracking target is 30 fps and a busy tracker runs at 31 fps
- **THEN** no reduction starts

#### Scenario: A higher tracking target keeps tracking readier
- **WHEN** the tracking target is 55 fps, a busy tracker runs at 50 fps at 60 fps and reaches 58 fps at 45 fps
- **THEN** the host cuts to 45 fps and keeps it

#### Scenario: A target of 60 is reached at 58
- **WHEN** the tracking target is 60 fps and a busy tracker runs steadily at 59 fps
- **THEN** no reduction starts

#### Scenario: Values outside the range or of the wrong type
- **WHEN** the config holds a value outside its range, or a value that is not a number
- **THEN** the host holds a number to the range, rounding a fraction, and uses the default in place of anything else

#### Scenario: Live change during a run
- **WHEN** the panel sends a new render target, tracking target and rate step to a managed desktop host
- **THEN** the host applies them at 60 fps with fresh timing and reports all three beside the governor state, and sending the same values again changes nothing

### Requirement: Page frames start in step with tracking passes

A host with Sync render with tracking on and a hand input SHALL issue the page's frames itself, on a clock at the page limit. Once a live input (a pass within 250 ms) has been busy below the tracking target for 1.5 s, the clock has run 3 s and the governor has had its first chance to cut, it SHALL start one frame per published hand frame, no closer than the page limit and no later than the render target allows. The governor SHALL hold cuts in the first window.

#### Scenario: Starved tracker
- **WHEN** a busy tracker runs at 33 fps below a 45 fps target, the page limit is 60 fps and the governor has made no cut
- **THEN** after the clock's 3 s reading and the governor's first chance, page frames start when each hand frame is published

#### Scenario: Frame starts at publication
- **WHEN** a tracking pass ends and its hand frame is published after the timing event
- **THEN** the page frame starts at the publication, or 8 ms after the timing event if no pose follows

#### Scenario: Green tracker
- **WHEN** tracking is at or above the target
- **THEN** page frames stay on the clock

#### Scenario: Switch off or no hand input
- **WHEN** the host starts with the switch off, or with no hand input
- **THEN** the browser keeps its own frame timer

### Requirement: Following a tracker is a trial

The host SHALL judge one frame per hand frame over 3 s and keep it only with a 3 fps gain over the clock or at the tracking target (58 fps at most), never below the baseline. Otherwise it SHALL return to the clock and retry after a backoff of 6 seconds doubling to 60. It SHALL recheck a kept mode against the clock every 15 s and return to the clock after five seconds at 58 fps or more. The host log SHALL give page frames, passes and mean pass time every five seconds.

#### Scenario: No gain
- **WHEN** one frame per hand frame leaves a 33 fps tracker under 36 fps after three seconds
- **THEN** the host returns to the clock and waits at least 6 seconds before trying again

#### Scenario: Following below the baseline
- **WHEN** one frame per hand frame gives 3 fps more than the clock but ends 2 fps below the baseline
- **THEN** the host returns to the clock

#### Scenario: Switch off at launch or no tracker
- **WHEN** the host starts with the switch off, or with no tracker
- **THEN** the page keeps its previous pacing

#### Scenario: Recheck of a kept mode
- **WHEN** following has been kept for 15 s
- **THEN** the host measures the clock for 3 s and keeps following only if it still beats the clock

### Requirement: Inputs are followed one by one

The host SHALL judge each input's passes on their own, follow the slowest starved input and start frames only at its hand frame publications.

#### Scenario: Two inputs
- **WHEN** a busy input runs at 30 fps beside a healthy 60 fps one
- **THEN** frames start only at the busy input's hand frame publications

### Requirement: Input plugins may be told when a page frame's GPU work is done

The native plugin interface SHALL let an input plugin provide an optional callback that the host calls once per page frame, in frame order, when a D3D11 query placed after the frame's GPU copy reports that the copy is done. Plugins built against an earlier interface version SHALL keep loading and running unchanged.

#### Scenario: Frames finish in order
- **WHEN** three page frames are copied and the GPU finishes the first two
- **THEN** the plugin is called for frames one and two in that order and not for frame three until it finishes

#### Scenario: A plugin from before the callback
- **WHEN** a plugin built against interface 1.3 is loaded
- **THEN** it loads, runs, and costs the host no GPU query

### Requirement: A stuck page frame query never holds the tracker

The host SHALL report a frame whose query has not finished after 100 ms as timed out, and a frame it cannot read as lost. Frames behind a timed-out frame SHALL be reported next.

#### Scenario: A stuck query
- **WHEN** a frame's query is still unfinished 100 ms after the frame was queued
- **THEN** the plugin is called for that frame with a timed-out status, and frames behind it are reported next

### Requirement: No GPU query without a running input that wants the signal

The host SHALL make no GPU query while no running input provides the callback.

#### Scenario: No input provides the callback
- **WHEN** every running input leaves the callback unset
- **THEN** the host places no query after any page frame

### Requirement: A page frame says whether a hand pass started it

The page-frame-done event SHALL carry a field that is 1 when the host started the frame because a published hand frame of the followed input was waiting, and 0 for a frame started on the clock, on the Render floor, after the wait for a hand frame ended, or by the browser's own timer. The field SHALL be appended to the event; a plugin reads it only where the event's size reaches it, and a plugin built for the earlier interface SHALL keep loading and running unchanged.

#### Scenario: A frame follows a hand pass
- **WHEN** the host starts a page frame right after a tracking pass published its hand frame
- **THEN** the event for that frame has the field set to 1

#### Scenario: A frame the Render floor starts
- **WHEN** no hand frame was published since the previous frame and the minimum page rate's interval has passed
- **THEN** the event for the frame the host starts has the field set to 0

#### Scenario: A plugin from before the field
- **WHEN** a plugin built against interface 1.4 receives the event
- **THEN** it sees a larger size than it was built with, reads its own members unchanged and ignores the appended field

### Requirement: The host can present each page picture at the next refresh

Unless the host starts with `--present-next-refresh=off`, a run with a hand input shown on a display and Sync render with tracking off at launch SHALL get a waitable swap chain and SHALL NOT wait inside Present. Its loop SHALL sleep on the swap chain's frame-latency handle and on the browser's request for work, and present as soon as a new page paint is copied and a slot is free. With no new paint it SHALL present the last picture once the slot has been free for one refresh.

#### Scenario: A hand run with no present option
- **WHEN** the host starts with a hand input shown on a display, Sync render with tracking off and no `--present-next-refresh` option
- **THEN** it presents at the next refresh and its start line says `present at the next display refresh`

#### Scenario: A paint lands while a slot is free
- **WHEN** a page paint is copied while the swap chain has a free slot
- **THEN** the host presents it at once and the Present call returns without waiting for the display

#### Scenario: A paint lands while the swap chain is full
- **WHEN** a page paint is copied and no slot is free
- **THEN** the host presents the newest copied picture when the next slot opens, and earlier unshown paints are skipped

#### Scenario: No new paint
- **WHEN** a slot has been free for one refresh and no new paint has been copied
- **THEN** the host presents the last picture again

#### Scenario: Option off or Sync on
- **WHEN** the host starts with `--present-next-refresh=off`, or Sync render with tracking is on at launch
- **THEN** the host paces and presents exactly as it did before the next-refresh present, and its start line names the option off or Sync on

#### Scenario: No hand input shown on a display
- **WHEN** the run has no hand input, or is the hidden diagnostic renderer or an icon render
- **THEN** the host keeps the browser's timer and the blocking Present, and its start line says the next-refresh present needs a hand input shown on a display

### Requirement: Headset Run takes WebXR hands whatever Input was saved

A Headset Run SHALL always use the WebXR hand policy and prepare the saved Hands preset's correction, because Input can turn Hands on while it plays; while Hands is off the page SHALL read no joints. Build and Publish SHALL keep the saved Input, so a page built with Hands off asks for no hands.

#### Scenario: Hands off at start, on later
- **WHEN** a Headset Run starts with Hands off and the person turns Hands on
- **THEN** WebXR hands enter the shared pipeline with the saved preset's correction
