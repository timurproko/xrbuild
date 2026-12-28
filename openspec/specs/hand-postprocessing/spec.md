# hand-postprocessing Specification

## Purpose

Adds one optional hand mesh from a separately installed local plugin during panel-managed desktop runs, without changing hand input or application code.

## Requirements

### Requirement: Discover installed mesh plugins passively
Mesh plugins SHALL declare a versioned sidecar entry and bounded settings schema with an origin-qualified identity. Discovery SHALL read metadata only, without importing code, starting a process or downloading assets. Missing, disabled and conflicting selections SHALL be reported without selecting another plugin.

#### Scenario: List installed options
- **WHEN** Hands opens with a mesh plugin installed
- **THEN** it is listed without execution, installation or user-state creation

### Requirement: One global optional selection
The global Hands profile SHALL store None or one selected mesh plugin and schema-versioned settings. Revision-safe saves SHALL preserve source, adjustments, unknown fields and unselected settings. Compatible managed desktop consumers SHALL follow committed post-processing configuration without restarting acquisition. Saved, applying, applied and drawing state SHALL remain distinct; unsupported older consumers SHALL report relaunch guidance.

#### Scenario: Select another plugin
- **WHEN** another plugin or None is committed during a compatible managed desktop run
- **THEN** the old mesh generation is retired and its processor is stopped before any replacement starts, while skeleton acquisition and interaction continue

#### Scenario: Concurrent edit
- **WHEN** the saved profile changed after the selector was loaded
- **THEN** Save reports a conflict without overwriting the newer data

#### Scenario: No owning run
- **WHEN** post-processing configuration is saved with no active managed consumer
- **THEN** only saved configuration changes and no processor, provider or installation starts

#### Scenario: Legacy consumer
- **WHEN** a consumer lacks the current-run configuration capability
- **THEN** saved values remain available for its next launch and status does not claim live application

### Requirement: Mesh-only processing never changes input
The plugin SHALL receive copies of the final sampled canonical skeleton after shared adjustments/filtering/prediction. It SHALL return only optional mesh geometry, never replacement joints or gestures. Dispatch, readiness and results SHALL never block or alter skeleton delivery, gestures, pointer or interaction. None SHALL start no processor and preserve existing input behavior bit-identically.

#### Scenario: Slow or healthy mesh plugin
- **WHEN** the same hand fixtures run with None, healthy or delayed mesh processing
- **THEN** skeleton values and gesture/interaction traces are identical

### Requirement: Supervised local desktop lifecycle
Only Hands sessions, panel-managed desktop Hand runs and verified hosted Hand packages SHALL own optional mesh processing with authenticated, consumer-epoch-bound traffic, containment from birth, bounded preparation and verified stop/crash cleanup. Mesh SHALL never acquire a camera lease. Optional startup or compatibility failures SHALL preserve skeleton input with a visible reason. Unverified cleanup SHALL not be reported as Stopped.

#### Scenario: Sidecar crashes or owner exits
- **WHEN** the mesh child crashes or its owning panel/run exits
- **THEN** mesh becomes unavailable, owned processing stops and ordinary hand input is not changed by mesh cleanup

#### Scenario: Uncooperative child and descendants
- **WHEN** a processor ignores Stop or pipe EOF, blocks in preparation, or leaves an owned descendant alive
- **THEN** bounded forced containment ends the owned tree without signalling any foreign process or relying on a reused numeric PID

#### Scenario: Stop races startup or replacement
- **WHEN** cancellation arrives during spawn, preparation, configure or processor replacement
- **THEN** no late completion can revive retired processing and cleanup completion is based on verified owned-process termination

#### Scenario: Hands Start pins optional processing
- **WHEN** the person explicitly starts Hands with saved post-processing configuration
- **THEN** that session owns its pinned initial mesh selection/settings alongside the provider, without waiting for optional preparation before skeleton delivery
- **AND** a missing processor/runtime or failed preparation does not fail acquisition or start another provider

#### Scenario: Hands page loss or provider crash
- **WHEN** the owning page disappears, its heartbeat expires, its provider crashes or the panel exits
- **THEN** session-owned mesh requests and credentials retire and its contained processing drains through verified cleanup

#### Scenario: Packaged app starts without the author workspace
- **WHEN** a hosted Hand package starts with a frozen mesh selection
- **THEN** the host starts its contained supervisor and creates an ephemeral app-only runtime handle while validating and preparing the runtime independently of skeleton acquisition
- **AND** missing or modified runtime files produce skeleton fallback without installation or choosing another layer
- **AND** the package uses only its frozen selection and package-relative runtime, without installation or following later preset edits

### Requirement: Bounded fresh geometry only
The path SHALL hold at most one frame in flight and one newest pending frame. New results SHALL pass finite-value, size, index, identity, generation and shared source-age admission checks. Fit age and articulation residual SHALL remain observable without expiring an already validated tracked-hand visual. Retired sessions/configurations, replaced identity, sampled-hand loss and disposal SHALL invalidate related geometry and topology.

#### Scenario: Late or malformed result
- **WHEN** a result exceeds the shared source-age admission bound, is oversized or invalid, or belongs to another pose epoch
- **THEN** it is discarded without replacing the last validated tracked-hand surface, skeleton visibility remains governed by appearance settings and status identifies the rejected result

#### Scenario: Retired configuration
- **WHEN** a result or cached topology belongs to a configuration retired by a newer requested generation
- **THEN** it cannot be displayed or counted as drawing the new generation, even if its pose association and topology label otherwise match

#### Scenario: Fast rigid hand motion
- **WHEN** a valid delayed result differs from the current skeleton by wrist translation and rotation but has a plausible articulation residual
- **THEN** raw displacement alone does not discard it and the surface follows the current wrist every render frame

#### Scenario: Unsafe articulation or degenerate anchor
- **WHEN** articulation differs substantially from a held fit or the current palm cannot supply a stable new orientation while the skeleton still displays that hand
- **THEN** the last validated surface remains visible using finite current-wrist placement and the last valid orientation as needed, with held-fit limitations reported rather than invented observation confidence or altered skeleton joints

#### Scenario: Paused processor or page
- **WHEN** no replacement result arrives within the source-age admission bound
- **THEN** the last validated surface remains available while its sampled hand remains visible, and original fit age and fresh-result evidence are not renewed by rendering or dispatch

### Requirement: Standard SDK mesh drawing
Standard drawing SHALL display valid optional mesh with common scene mapping, no repeated adjustments, global bone colour and an opaque single-sided lit material independent of skeleton opacity. Joints/Bones switches SHALL affect only skeleton components; selecting mesh or None SHALL not change them. Visual opt-out SHALL suppress skeleton and mesh while preserving interaction. Missing, preparing, late or failed mesh SHALL not override skeleton appearance choices.

#### Scenario: Mesh appears without app edits
- **WHEN** the selected plugin returns valid current geometry
- **THEN** standard drawing displays it using global bone colour and opaque single-sided lighting without changing joints or applying adjustments twice

#### Scenario: Visual opt-out
- **WHEN** the app disables standard hand drawing
- **THEN** neither skeleton nor mesh is attached and input still works

#### Scenario: Saved plugin is missing
- **WHEN** a desktop app runs after the selected plugin was removed
- **THEN** skeleton input continues and Hands reports the missing-plugin fallback without erasing the selection

#### Scenario: Independent appearance switches
- **WHEN** the person hides or shows skeleton joints/bones while a valid mesh is enabled, or selects mesh/None while joints/bones are visible
- **THEN** mesh visibility follows only valid selected mesh output and skeleton visibility follows only its appearance switches

#### Scenario: Skeleton opacity changes
- **WHEN** skeleton opacity is changed while mesh is enabled
- **THEN** skeleton opacity changes independently and mesh remains opaque with back faces culled

### Requirement: Excluded contexts remain skeleton-only
Browser previews, ordinary published web builds and unmanaged launches without verified portable metadata SHALL NOT use the optional sidecar. A verified hosted package MAY admit only its frozen published app document. Both Embed modes SHALL carry the same selected CPU mesh and provider prerequisites locally. Credentials and author paths SHALL NOT enter output. Mesh SHALL NOT block excluded operations or erase choices; Hands SHALL disclose the limitation in one line.

#### Scenario: Publication with a saved mesh selection
- **WHEN** a Hand app is previewed or published as a web build with a mesh plugin selected globally
- **THEN** the existing operation proceeds without mesh processing or mesh runtime credentials

#### Scenario: Package with a saved mesh selection
- **WHEN** a Hand app is packaged with a supported CPU mesh selected, with either Embed value
- **THEN** the pipeline requires its declared runtime and supervisor so the verified package can run without the author's workspace

#### Scenario: Embed off with an enabled mesh
- **WHEN** a Hand app requests a package with Embed off and a supported CPU mesh
- **THEN** its selected tracker and mesh closure is included exactly as for Embed on, alongside the canonical published app URL, without a mesh-specific refusal
- **AND** only the owning host's admitted selected app can use that local mesh; ordinary browsers visiting the publication remain skeleton-only

#### Scenario: Embed off without mesh
- **WHEN** a package requests Embed off with mesh None or disabled
- **THEN** the existing published-address precondition remains and output does not claim an offline app guarantee

### Requirement: Negotiated final-pose observations
A capable processor SHALL receive 21 final panel-metre joints with aligned provider confidence, explicit observation support and nonnegative observation age on the consumer's mapped monotonic clock. Prediction SHALL not refresh observation evidence. Unknown confidence or timing SHALL remain explicitly unknown; fit residuals SHALL not substitute for acquisition support. Legacy processors SHALL receive only their negotiated contract.

#### Scenario: Partly unsupported finger
- **WHEN** acquisition publishes low or zero confidence for some joints of an otherwise accepted hand
- **THEN** the final pose retains those exact scores and support facts after adjustment, filtering and prediction instead of presenting all joints as observed

#### Scenario: Repeated sampling without capture
- **WHEN** a supported joint is sampled repeatedly without a newer observation
- **THEN** its observation age increases and prediction does not become a fresh observation

#### Scenario: Unknown observation provenance
- **WHEN** an older/custom consumer cannot provide acquisition scores or trustworthy mapped age
- **THEN** capability/status reports unknown evidence and no full-confidence or zero-age observation is invented

### Requirement: Acknowledged live configuration
Capable processors SHALL declare bounded live versus reprepare settings and accept validated run-bound configure messages with ordered generations and settings schema version. Applied acknowledgement SHALL identify the exact generation and sanitized values. At most one applying and one newest pending configuration SHALL exist. Duplicate, stale, foreign-run or unsupported acknowledgements SHALL not advance applied state.

#### Scenario: Cached quality setting changes
- **WHEN** a declared live setting changes while a compatible run is active
- **THEN** the processor atomically applies and acknowledges the new generation without ending the run, and subsequent accepted results identify that generation

#### Scenario: Rapid edits and delayed acknowledgement
- **WHEN** several configuration commits arrive while an earlier one is applying
- **THEN** only the newest pending values remain, and an older acknowledgement cannot claim the latest values were applied or drawn

#### Scenario: Configure rejection
- **WHEN** a processor rejects a change, fails preparation or never acknowledges within its allowance
- **THEN** desired saved values remain distinct from applied state, stale geometry is not relabelled, and skeleton input remains unaffected with a bounded reason

### Requirement: Bounded preparation with progress
A capable plugin SHALL declare a preparation allowance accepted only within a finite core bound. Startup and reprepare SHALL expose Preparing, Ready or Failed with bounded progress/status and reason. Progress SHALL not extend the hard allowance. Ready SHALL mean usable processing for an acknowledged generation, not completion of a pipe write or proof of rendering.

#### Scenario: Cold preparation exceeds ten seconds
- **WHEN** a processor prepares for seventeen seconds within its declared allowance
- **THEN** it remains Preparing rather than failing at ten seconds, while skeleton delivery and interaction proceed normally

#### Scenario: Device change requires preparation
- **WHEN** a declared reprepare setting changes during a run
- **THEN** mesh enters Preparing and retires incompatible output without ending the owning app/input session, and becomes Ready only for the acknowledged new generation

#### Scenario: Endless progress or invalid allowance
- **WHEN** progress continues past the hard deadline or a declaration requests an invalid or excessive allowance
- **THEN** mesh fails with a bounded reason and owned cleanup completes without waiting on interaction

### Requirement: Checked writable runtime resolution
An opted-in declaration SHALL resolve a plugin-owned prepared runtime generation beneath the user's ~/.xrbuild using a complete checked receipt bound to plugin identity, source/declaration inputs and output integrity. Launch files SHALL be contained regular unlinked files and checked again before spawn. Discovery SHALL remain passive; unsafe, missing, stale or incomplete state SHALL report unavailable without PATH search, implicit setup or source-tree writes.

#### Scenario: Runtime outside the source folder
- **WHEN** a plugin has a valid prepared program and model files in its owned user-home generation
- **THEN** the checked program can launch with its contained runtime root without core identifying the runtime language, model names or device implementation

#### Scenario: Unsafe or stale runtime
- **WHEN** a receipt belongs to another owner/source, is incomplete, has modified output, or resolves through traversal, symlinks, junctions or hard links
- **THEN** launch is refused with a safe reason, existing files are preserved, and no ambient executable is substituted

#### Scenario: Legacy source-contained program
- **WHEN** a legacy plugin declares its valid source-contained program
- **THEN** it remains usable under existing containment rules without requiring a runtime receipt or rewriting its declaration

### Requirement: Backward-compatible mesh capabilities
Declaration, processor and consumer capability versions SHALL be negotiated independently of the unchanged provider ABI and HANDS wire layout. Legacy version-one processors/consumers SHALL retain their supported launch-time mesh behavior. New-only control, observations or generations SHALL never be sent to a peer that did not negotiate them; unsupported combinations SHALL produce honest skeleton fallback or relaunch guidance.

#### Scenario: Compatibility combinations
- **WHEN** old/new declarations, processors and SDK consumers are paired
- **THEN** only their shared supported contract is used, and live configuration or observation support is never falsely acknowledged

### Requirement: Current-pose mesh compensation
Between processor results standard mesh drawing SHALL place the last validated surface at the current final sampled skeleton every render frame: the palm from current wrist translation and available stable orientation, and, while that orientation is current, each finger and thumb bone from its own motion since the fit's skeleton. Source geometry and skeleton input SHALL remain unchanged, compensation SHALL not accumulate across frames, and fit age SHALL remain distinct from current placement.

#### Scenario: Translation and rotation between replies
- **WHEN** the hand translates and rotates through several renders before another result arrives
- **THEN** the mesh follows the current wrist using the original associated pose, without cumulative drift or a mesh-derived interaction pose

#### Scenario: Fingers bend between replies
- **WHEN** a finger bends or straightens after the fit was made and before the next result arrives
- **THEN** the surface near that finger follows its current bones instead of keeping the fitted bend, while the palm placement and the residual gate stay as before

#### Scenario: Weights from surface and skeleton only
- **WHEN** a plugin sends a surface with or without its own skin data
- **THEN** drawing derives vertex weights from the surface and the final skeleton alone, ties to no hands layer, and recomputes normals from the deformed surface

#### Scenario: Same source in Hands and managed app
- **WHEN** both consumers process equivalent final poses, profile generations and delayed results
- **THEN** they use the same runtime-owned retention, compensation and lifetime policy without viewport-specific overrides

#### Scenario: Delayed motion acceptance
- **WHEN** both installed processor paths are exercised in real Hands and a managed app before and after the correction
- **THEN** reporting includes exact branch-attributed per-hand render logs, tracked post-first-fit missing-frame counts, fit age, residual, processor omissions and rendering cadence, with zero missing mesh renders while the same sampled hand stays visible and honest held-articulation limitations

### Requirement: Layer card prerequisite state

While a selected mesh plugin needs setup, or its saved settings need an optional runtime that is not installed, the layer card SHALL show a Prerequisite state from its first render, including while a layer choice saves. Only Install, and the setting that asks for the optional runtime, SHALL stay active; Retry SHALL be hidden.

#### Scenario: Missing runtime
- **WHEN** the selected plugin's runtime is not installed
- **THEN** the card shows Prerequisite and Install, and its settings, colour and on switch are disabled

#### Scenario: Optional runtime for a setting
- **WHEN** a setting selects an optional runtime that is not installed
- **THEN** the card shows Prerequisite and Install, and that setting stays editable so the person can switch back

### Requirement: Stale runtime is a setup step

Discovery SHALL compare a prepared runtime's receipt with the current plugin source and report a mismatch as needing setup with a plain reason, never as Ready. When the runtime is installed and the plugin's setup can re-check it, Install SHALL re-bind it to the current source without downloading.

#### Scenario: Plugin updated after setup
- **WHEN** a plugin's source changes after its runtime was prepared
- **THEN** the layer shows Prerequisite, and Install re-checks the installed files and writes a new receipt without downloading or asking for files again

### Requirement: Local files for setup

A setup plan SHALL be able to name one local file the person must choose, by label and file types. The Install dialog SHALL ask for it with a design-system button and show the chosen name, keep Install disabled until it is chosen, copy it to a private folder of the user's profile for that install only, pass its path to the installer and delete the copy when the install ends.

#### Scenario: Licensed archive
- **WHEN** a setup needs a licensed archive that cannot be downloaded
- **THEN** the person chooses it in the Install dialog, no command is needed, and no copy remains after the install

### Requirement: Per-hand held mesh between results
The SDK SHALL retain each hand's last validated surface throughout that sampled skeleton's visible lifetime after its first valid fit. Missing, late, empty or rejected results, temporary support loss and transient exchange failures SHALL NOT create mesh gaps. Actual hand loss, identity replacement, explicit layer/session/configuration retirement and disposal SHALL clear related output. Held drawing SHALL NOT refresh fit age or observation support.

#### Scenario: Processor skips repeated samples
- **WHEN** a processor answers renders that repeat the same provider sample with no mesh for a hand
- **THEN** the hand keeps its compensated mesh without refreshing its source age for as long as that sampled hand remains visible

#### Scenario: Omission cannot renew stale geometry
- **WHEN** successive valid results omit a still-present hand beyond the retained surface's former display source-age bound
- **THEN** the hand retains its last validated visual, while original fit age continues increasing and no new fit or applied-generation evidence is fabricated

#### Scenario: Partial acquisition omission
- **WHEN** a capture omits one hand but the SDK still samples its grace-held skeleton alongside another tracked hand
- **THEN** both previously fitted hands retain their mesh until their respective sampled skeletons disappear or are explicitly retired

#### Scenario: Transient exchange failure
- **WHEN** a tracked hand has a validated surface and one exchange times out, fails transport or contains malformed output without retiring the layer
- **THEN** the failed exchange cannot erase that surface, publish its invalid geometry or retire an unaffected companion hand

#### Scenario: Real loss and retired reply
- **WHEN** the sampled hand disappears or its identity, side, epoch or configuration is replaced
- **THEN** its held mesh and topology retire, and an old reply cannot revive them or claim the replacement configuration is drawing

### Requirement: Mesh selection per hand preset

Each hand preset SHALL carry its own mesh selection, on/off state and schema-versioned per-plugin settings, validated like the global selection; Default's SHALL be the global Hands profile's. Managed desktop runs SHALL use their starting preset. Hosted packages SHALL freeze that preset's declared verified CPU mesh closure independently of Embed. Browser previews and published web builds SHALL remain skeleton-only for mesh.

#### Scenario: Two presets with different layers
- **WHEN** one preset selects a mesh plugin and another selects None
- **THEN** editing either on the Hands page leaves the other's selection and settings unchanged

#### Scenario: Run with a preset's layer
- **WHEN** a managed desktop app starts with a preset that selects an available mesh plugin
- **THEN** that plugin and that preset's settings are used for the run

#### Scenario: Package with a mesh preset
- **WHEN** an app whose preset selects an enabled mesh plugin is packaged as a Desktop or station app with either Embed value
- **THEN** the pipeline resolves its complete declared runtime, service and notice closure for supported CPU execution without changing preset settings
- **AND** unavailable distributed prerequisites block Build instead of silently omitting payloads; optional first-run user-supplied data is a separate later contract

#### Scenario: Publish with a mesh preset
- **WHEN** an app whose preset selects a mesh plugin is published as a web build
- **THEN** the operation proceeds without mesh processing or mesh runtime files and does not erase the saved selection

#### Scenario: No Hand or mesh off
- **WHEN** the app does not use Hand or the resolved preset selects None or disables mesh
- **THEN** no mesh runtime or mesh supervisor is resolved for delivery

### Requirement: Separate passive correction declaration

Plugins SHALL support one v1 handCorrection entry with a contained built JavaScript module, stable owner-qualified identity, label and settings version. Settings SHALL allow only bounded boolean, finite bounded number or select values with valid defaults. Optional filteringPolicy SHALL be owns-smoothing or pre-filter; omission SHALL mean owns-smoothing. Provider, mesh execution, stage-order and bypass-policy fields SHALL NOT be correction fields.

#### Scenario: Bounded settings
- **WHEN** a declaration contains at most eight valid settings and supported bounded values
- **THEN** parsing returns validated metadata and value resolution inherits only declared defaults

#### Scenario: Invalid setting or role field
- **WHEN** metadata contains unknown fields, invalid defaults, duplicate keys or program/args/runtime/stage-order fields
- **THEN** correction parsing fails instead of interpreting the entry as a provider or mesh process

#### Scenario: Filtering policy
- **WHEN** a module declares pre-filter or owns-smoothing
- **THEN** discovery exposes that policy and activation checks it against the module's policy without making it a user tuning option

#### Scenario: Earlier declaration
- **WHEN** an existing version-one declaration omits filteringPolicy
- **THEN** it keeps the original owns-smoothing semantics and passive discovery remains nonexecuting

### Requirement: Passive correction catalog availability

Correction discovery SHALL use existing enabled/origin catalog rules and stable owner-qualified identities. Missing, disabled, unsafe or conflicting modules SHALL remain unavailable without another owner winning by scan order. Discovery SHALL NOT evaluate modules, write settings, build/install dependencies, query devices, spawn processing or select a correction for a run.

#### Scenario: Discovered module throws on evaluation
- **WHEN** an otherwise valid module would throw if evaluated
- **THEN** metadata and static source discovery succeed without executing it and no profile/build state is created

#### Scenario: Conflicting or missing origin
- **WHEN** the selected owner is ambiguous, disabled or lacks its module while another origin exists
- **THEN** no other owner is silently substituted

### Requirement: Checked static correction closure

Discovery SHALL check a bounded regular unlinked JavaScript closure of static relative imports/reexports, reject traversal, remote/bare/dynamic imports and linked paths, and bind the ordered file inventory to a content hash. Expected-hash rechecking SHALL refuse changed contents. These checks SHALL be documented as consistency checks for trusted code, not sandboxing or runtime readiness.

#### Scenario: Dependency changes
- **WHEN** any static dependency changes after a closure hash was captured
- **THEN** discovery reports a different identity and expected-hash rechecking fails

#### Scenario: Unsafe dependency or excessive closure
- **WHEN** an import escapes containment, resolves through a link, uses ambient/dynamic loading or exceeds closure bounds
- **THEN** the module is unavailable without evaluating it

### Requirement: Bounded mesh visibility hysteresis
Standard mesh drawing SHALL share a tracked-hand lifetime policy in managed apps and Hands. A visible validated surface SHALL NOT oscillate due to fit-age, residual, confidence or inference-cadence gates while its sampled skeleton remains visible. Finite placement and identity/configuration fences SHALL remain enforced. Missing fresh fits SHALL remain distinguishable from missing visuals, without extending skeleton loss grace or claiming fresh support.

#### Scenario: Brief threshold excursion
- **WHEN** a visible hand has one late or over-soft-residual render followed by a newer fit
- **THEN** its mesh stays visible with current-pose placement and original source age until the newer fit replaces it

#### Scenario: Persistent excursion and recovery
- **WHEN** old fit-age or residual thresholds remain exceeded while the same sampled skeleton continues and a valid replacement later arrives
- **THEN** the last validated surface stays visible throughout, replacement occurs without a missing render and held-fit limitations remain observable

#### Scenario: Unsafe input during grace
- **WHEN** a hand changes handedness or identity, its epoch or configuration retires, its sampled skeleton expires or the client closes
- **THEN** retained geometry clears immediately and neither visibility holding nor a late reply resurrects it

#### Scenario: Temporary anchor support loss
- **WHEN** the skeleton remains visible with finite joints but current anchor support is weak or its palm frame is temporarily degenerate
- **THEN** retained skin stays finite and visible using its last valid orientation with current wrist translation, without refreshing support or extending the skeleton's lifetime

### Requirement: Independent per-preset correction choice

Each hand preset SHALL store Off by default or an ordered list of skeleton layers (correction format version 2), each with a correction identity, enabled state and schema-versioned per-module settings, independently of mesh. The list SHALL hold at most one layer per place, and its order SHALL be the run order. Revision-safe writes SHALL preserve everything else, and reading or saving an idle preset SHALL NOT start anything.

#### Scenario: Existing workspace
- **WHEN** an existing preset has no correction choice
- **THEN** correction is Off and reading the preset does not create or rewrite state

#### Scenario: Unrelated fields and missing modules
- **WHEN** correction is edited, or a saved module is missing or disabled
- **THEN** source, adjustments, unrelated fields and unselected settings are preserved, the missing or disabled selection itself stays saved, and nothing is substituted for the missing module

#### Scenario: Version 1 preset
- **WHEN** a preset saved with one correction choice at version 1 is read
- **THEN** it shows as one layer with its enabled state and settings intact, and nothing is rewritten until correction is edited

#### Scenario: Layer added
- **WHEN** a skeleton layer is added to a preset that already has one
- **THEN** the new layer runs after the layers already saved

#### Scenario: Layer disabled or replaced
- **WHEN** a correction layer is switched off or another module is chosen for its place
- **THEN** per-module settings survive, the layer keeps its place in the order, and mesh/provider choices and the other layer remain unchanged

#### Scenario: Reorder
- **WHEN** a reorder names every saved layer once, in a new order
- **THEN** the preset saves that order with each layer's enabled state and settings unchanged, and a run applies the layers in that order

#### Scenario: Stale reorder
- **WHEN** a reorder names other layers than the saved ones, or comes from an older revision
- **THEN** it is refused and the saved order stays

#### Scenario: Concurrent edits
- **WHEN** two editors change unrelated fields or the same correction field
- **THEN** unrelated changes are preserved and same-field conflicts require explicit recovery rather than overwriting either intention

### Requirement: Checked live correction activation

Only an explicitly selected, enabled trusted module SHALL activate through a bounded checked content-addressed closure and run-scoped same-origin artifact. Closure hashes SHALL be rechecked before activation; absolute author paths and arbitrary URLs SHALL NOT reach consumers. Import/create SHALL happen outside capture processing. Late preparation and retired descriptors SHALL NOT reactivate a consumer.

#### Scenario: Dependency changes before activation
- **WHEN** a selected module dependency no longer matches the checked closure hash
- **THEN** activation fails visibly to raw input without evaluating unchecked source or substituting another module

#### Scenario: Unselected module
- **WHEN** a module is merely discovered or another module is selected
- **THEN** the unselected module is not imported, created or invoked

#### Scenario: Late import completion
- **WHEN** a module finishes preparation after its run, preset or configuration was retired
- **THEN** it is disposed rather than becoming the active correction

### Requirement: Shared live correction delivery

Hands and managed live apps SHALL share validated correction delivery and processing. Idle edits SHALL target their preset's Hands consumer; managed-run edits SHALL target only that run without writing presets. Source binding and frame-boundary application SHALL remain intact. Existing status SHALL distinguish saved, preparing, applied and failed; older consumers SHALL receive rebuild/relaunch guidance, never false active acknowledgement.

#### Scenario: Hands and managed app use one preset
- **WHEN** both admit equivalent provider captures with the same applied correction configuration, clocks and profile
- **THEN** they produce equivalent corrected input, gestures and final sampled skeletons

#### Scenario: Stale preset edit during a managed run
- **WHEN** an editor tries to save correction to a workspace preset while Hands controls an app
- **THEN** the write is rejected rather than retargeting the run or changing the preset

#### Scenario: Managed correction overrides
- **WHEN** correction is changed while Hands controls a managed app
- **THEN** only that run receives the change and Stop discards it without saving presets
- **AND** retired run reads, writes and Retry requests cannot modify the idle preset or a replacement run

#### Scenario: Configuration saved before preparation
- **WHEN** a choice saves while loading is pending or fails
- **THEN** status does not claim it applied and ordinary raw skeleton input remains available

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose Smoothing as an engine that owns smoothing and prediction, with six declared settings, and allow another module to register without provider-specific ingress code. Off SHALL remain the default. Smoothing SHALL predict by the estimated velocity, by Prediction's share of the display lead and no further than the estimate is certain of, and keep a moving hand up for the hand filter's late-pose window.

#### Scenario: First available module
- **WHEN** the person explicitly selects Smoothing in a compatible live consumer
- **THEN** its adapter runs through the same validated ingress as other modules, subject to the same runtime allowance and raw-bypass policy
- **THEN** it gates outliers, fits the palm as one rigid body, estimates the palm and bone directions with speed-dependent noise, enforces learned bone lengths and the palm shape, and predicts the pose to display time

#### Scenario: Independent corrector registration
- **WHEN** another available module registers with either filtering policy
- **THEN** it can be selected without rewriting source-specific transport or adding a new control

#### Scenario: Lazily loaded module in the panel
- **WHEN** Hands loads Smoothing from the panel's SDK
- **THEN** every module it imports, statically or on demand, is served, so adding the layer never fails on a missing file

#### Scenario: Settings change without rebuilding
- **WHEN** only setting values of the selected module change and the module can configure itself
- **THEN** the running instance receives them without a new stage, reset or boundary, and a module that cannot configure itself is rebuilt as before

#### Scenario: Pose-space engine
- **WHEN** Smoothing processes a hand
- **THEN** it gates outliers, fits the palm as one rigid body, filters unit bone directions, enforces learned bone lengths and the palm shape, and predicts the pose to display time

#### Scenario: Smoothing at a measured display lead
- **WHEN** Smoothing predicts a hand moving at 1 m/s tracked at 60, 30 or 26 fps, poses arrive 25, 40 or 61 ms after capture and the page's display lead is 69 ms
- **THEN** every draw until the next pose shows the wrist within 3 mm of where it is when the frame lights the panel

#### Scenario: Smoothing's look-ahead follows the measured delay
- **WHEN** Smoothing at a 69 ms display lead draws a pose 300 ms after its capture
- **THEN** the pose is carried to the window's limit: the delay plus 1.5 intervals, never under 50 ms, plus the lead past 8 ms and an interval of fade, not to where the hand is 300 ms on

#### Scenario: Smoothing at the default display lead
- **WHEN** the display lead is 8 ms or shorter
- **THEN** Smoothing draws the same joints as when the runtime gives no display lead

#### Scenario: Smoothing glides a new pose in
- **WHEN** Smoothing, told a 69 ms display lead, draws a recorded hand with a PC's own camera arrivals and draw times at tracking about 59 fps
- **THEN** under 45% of the moving wrist's draws step under half or over 1.5 times its true step, with a step error under 6.5 mm and the wrist trailing under 12 mm

#### Scenario: Smoothing at slower tracking
- **WHEN** Smoothing, told a 69 ms display lead, draws that recorded hand with the PC's own camera arrivals and draw times and tracker passes long enough for tracking about 31 or 26 fps
- **THEN** the moving wrist trails where it is when the frame lights the panel by no more than 1 mm beyond what the hand filter's wrist trails in the same replay

### Requirement: Correction distribution remains explicitly deferred

Raw recordings SHALL retain provider data, not corrected frames or correction snapshots. Retained legacy replay SHALL stay correction-off; admitted hand tracks SHALL use their running target's current correction without loading a snapshot. Packaging/native export/publication SHALL keep existing correction omission/reporting. Output SHALL contain no live correction descriptor, author path, credential or false active claim.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed through its retained legacy path
- **THEN** raw samples retain their existing format and replay stays correction-off rather than adopting the live preset

#### Scenario: Build with a live correction selected
- **WHEN** a Hand app is packaged or natively exported with an enabled correction selected
- **THEN** Build proceeds without correction and its report explicitly names the omitted correction and states that the packaged app runs without it, without disabling Build

#### Scenario: Publication with a live correction selected
- **WHEN** a Hand app is published with an enabled live correction selected
- **THEN** web publication retains existing correction-off output without a live module handle or correction claim

#### Scenario: Correction disabled
- **WHEN** a Hand package or native export uses correction Off or a disabled correction choice
- **THEN** ordinary frozen skeleton profile processing remains supported and no correction module or live descriptor is included

#### Scenario: Admitted current-target input
- **WHEN** an admitted v2/v3 hand track supplies the running target
- **THEN** the current selected correction, settings, filtering policy and ordinary raw-bypass/failure behavior process it, without recording-owned pipeline authority

### Requirement: Opt-in mesh visibility diagnostics
Explicitly enabled bounded diagnostics SHALL distinguish sampled skeleton presence, processor supply, result acceptance, retained fit state and actual mesh drawing per hand-render, with exact omission or retirement reasons. Diagnostics SHALL be off by default and SHALL NOT record authorization secrets, private paths or raw joint coordinates.

#### Scenario: Trace a mesh-only gap
- **WHEN** diagnostics record a render with a visible sampled skeleton but no mesh after a valid first fit
- **THEN** the record identifies the responsible decision or lifecycle event rather than inferring a reason solely from age or residual

#### Scenario: Held geometry is drawn
- **WHEN** a tracked hand renders a retained surface without a fresh inference result
- **THEN** diagnostics distinguish actual drawing from fresh fit availability and preserve original source age

#### Scenario: Diagnostics disabled or bounded
- **WHEN** diagnostics are disabled or an enabled recording reaches its capacity
- **THEN** disabled recording creates no per-frame log, enabled storage stays bounded and neither case blocks hand input or rendering

### Requirement: Build-only packageability feedback

Build SHALL disable its action and show the shared pipeline reason in its tooltip for an unbuildable Hand preset. Non-CPU mesh guidance SHALL ask to change the preset's mesh to CPU or choose another preset. The existing Hands preset status pill SHALL remain unchanged, with no new pill/state/label. Run and Publish SHALL NOT consult packageability policy.

#### Scenario: Unsupported mesh mode
- **WHEN** Build displays a preset whose mesh is not set to a declared CPU value
- **THEN** Build is disabled with the same CPU-guidance tooltip as the authoritative pipeline error, while the existing preset pill behaves unchanged

#### Scenario: Correction and Embed are independent of CPU support
- **WHEN** a supported CPU preset has correction enabled or the package selects Embed off
- **THEN** neither condition creates a preset refusal or disabled-Build tooltip; correction omission is reported and the ordinary publication precondition remains

#### Scenario: Support pending or changed
- **WHEN** package support is unknown, its read fails, or the preset/settings change
- **THEN** Build stays disabled until the current support answer permits it and its tooltip explains the current reason

#### Scenario: Run and Publish
- **WHEN** a non-CPU preset is used for Run or Publish
- **THEN** existing action/readiness behavior remains unchanged by packageability checks

### Requirement: Packaged verification has an independent bounded phase

Packaged mesh startup SHALL verify exact runtime membership and SHA-256 asynchronously in a cancellable Verifying phase with its own finite deadline. Preparing SHALL begin only after successful verification and SHALL receive the full processor allowance. Neither phase SHALL block skeleton acquisition or interaction, extend deadlines through progress, execute unchecked bytes or revive a retired launch.

#### Scenario: Hashing exceeds the preparation allowance
- **WHEN** a connected active consumer's valid runtime hashing lasts longer than the declared processor preparation allowance but remains within the verification limit
- **THEN** mesh stays Verifying, skeleton delivery continues and successful verification gives the processor its full Preparing allowance

#### Scenario: Verification deadline or cancellation
- **WHEN** verification reaches its deadline, Stop arrives or the owning launch retires before hashing completes
- **THEN** pending work terminates without spawning the processor and cannot later transition to Preparing or Ready

#### Scenario: Exact inventory remains mandatory
- **WHEN** verification finds a changed, missing, unexpected, linked or case-colliding runtime file
- **THEN** mesh fails with a bounded skeleton-only reason before processor execution, even if all other files are valid

#### Scenario: Connection watchdog remains independent
- **WHEN** no owning consumer connects within its bounded initial allowance or an admitted consumer's heartbeat expires during verification
- **THEN** the launch retires and verification cannot continue into an orphan processor, regardless of its remaining verification time

#### Scenario: Preparation and cleanup keep their bounds
- **WHEN** a verified processor never acknowledges readiness, sends endless progress, crashes or ignores Stop
- **THEN** its preparation deadline and owned-tree termination checks remain enforced independently of verification time

### Requirement: Verification status preserves older mesh peers

Current capable consumers SHALL distinguish Verifying from Preparing without treating either as Ready or drawing. Older consumers SHALL receive only their negotiated state vocabulary, with unchanged preparation and processor protocol behavior. Capability negotiation SHALL NOT alter skeleton/provider ABI, pose admission, retained-geometry policy or live panel preparation semantics.

#### Scenario: Current consumer sees verification
- **WHEN** a consumer negotiates verification-phase reporting with a packaged host
- **THEN** it accepts and exposes Verifying while keeping applied and drawing generation unset until acknowledged readiness

#### Scenario: Older consumer connects
- **WHEN** a consumer lacks verification-phase reporting support
- **THEN** the host uses a compatible non-ready startup state while keeping independent internal deadlines and all existing authentication and epoch fences

### Requirement: Packaged launch remains responsive during process creation

Packaged mesh SHALL answer authenticated connection and heartbeat requests and expose non-ready status during slow supervisor creation and bootstrap. Stop and expiry SHALL promptly retire launch eligibility without waiting for that work's state lock. Preparation SHALL include contained process startup after verification. Retired work SHALL NOT execute or publish readiness; cleanup SHALL retain ownership until late creation and descendants are verified drained.

#### Scenario: Cold launch outlasts the initial SDK request window
- **WHEN** supervisor creation remains stalled beyond the SDK's two-second initial connection window but within the declared preparation allowance
- **THEN** the gateway answers connection and heartbeat requests promptly with Preparing, status remains readable and the same consumer can later receive acknowledged Ready and geometry without reconnecting

#### Scenario: Independent verification before cold launch
- **WHEN** valid hashing lasts longer than the processor allowance and is followed by slow contained startup while the consumer heartbeats
- **THEN** Verifying remains responsive and Preparing starts after successful hashes, charging all subsequent spawn and bootstrap time to its unchanged full allowance

#### Scenario: Stop races late suspended creation
- **WHEN** Stop retires a launch while process creation is outstanding and creation later returns
- **THEN** retirement and status access are not blocked by the creation state lock, the retired process never resumes or becomes Ready and cleanup verifies its owned tree empty before reporting Stopped

#### Scenario: Preparation expires before worker readiness
- **WHEN** supervisor or worker startup exceeds the declared preparation allowance despite valid consumer heartbeats or progress
- **THEN** mesh fails specifically for preparation, owned work drains and neither late startup nor a late readiness message can revive it

### Requirement: Packaged failures identify the expired budget and elapsed phases

Packaged mesh failures SHALL distinguish verification, preparation, initial-consumer, active-consumer and in-flight-frame expiry. Measurements SHALL include elapsed verification and preparation, consumer elapsed time with admission state, and the failure phase and timeout cause. Failure before Ready SHALL retain time already spent preparing; diagnostic fields SHALL NOT disclose credentials, author paths or raw hand data.

#### Scenario: Preparing fails before its first Ready
- **WHEN** startup fails or times out after spending time in Preparing without acknowledging readiness
- **THEN** failure measurements retain nonzero elapsed preparation and completed verification time rather than reporting preparation as unstarted, with phase and cause matching the failure

#### Scenario: Consumer and frame expiry remain separate
- **WHEN** the initial consumer allowance, admitted heartbeat allowance or in-flight frame allowance expires independently while other budgets remain valid
- **THEN** failure identifies that exact budget and its elapsed time without misattributing it to verification or preparation

#### Scenario: Failure snapshot remains stable
- **WHEN** status is read repeatedly or Stop drains work after a terminal failure
- **THEN** the recorded failure phase, cause and elapsed times remain attributable to the original failure rather than later cleanup time

### Requirement: Packaged published mesh admits one app document
Only the owning host's top-frame document matching its frozen published HTTPS URL, origin, app identity and exact route SHALL receive packaged mesh access. Foreign frames, other apps on the same origin and unmanaged browsers SHALL NOT receive that access. Admission SHALL use authoritative browser document identity, not page-supplied identity alone. Missing or invalid admission SHALL preserve skeleton-only app operation.

#### Scenario: Selected published app
- **WHEN** a compatible published app loads at the package's exact frozen address in the owning host's top frame
- **THEN** it can send final-pose copies to the packaged local CPU mesh and receive validated geometry without accessing author workspaces or fetching hand-module bytes

#### Scenario: Foreign origin
- **WHEN** a page on another origin asks for mesh or copies admission fields
- **THEN** the host refuses access without supplying a mesh capability or geometry

#### Scenario: Foreign frame
- **WHEN** a same-origin or cross-origin child frame, popup or other browser requests mesh, including through a borrowed bridge function
- **THEN** it is refused because it is not the admitted owning top-frame context

#### Scenario: Same-origin other app
- **WHEN** a different path, query route or fragment route on the admitted origin requests mesh
- **THEN** it is refused even if it supplies the admitted app's identity

### Requirement: Published mesh capabilities retire with their document
Ephemeral mesh capabilities SHALL be issued only after admission and bound to host instance, document generation, exact route and one consumer epoch. Navigation, redirect, context loss and host shutdown SHALL revoke admission before further mesh dispatch or delivery. Reused grants, retired credentials, duplicate sequences and foreign epochs SHALL NOT attach another consumer or revive retired geometry. Credentials SHALL NOT enter URLs, logs or published output.

#### Scenario: Redirect leaves the app
- **WHEN** initial loading or later navigation redirects to a foreign origin or a different app route on the same origin
- **THEN** any earlier admission is revoked and the destination has no mesh access

#### Scenario: Navigation races a reply
- **WHEN** the admitted page navigates while a mesh request is in flight
- **THEN** dispatch eligibility retires immediately and the old reply cannot deliver geometry to the new document

#### Scenario: Replayed capability or request
- **WHEN** a captured grant, token or authenticated message is reused by another host, frame, document, consumer epoch or duplicate sequence
- **THEN** it is refused without replacing the current consumer or extending its lease

#### Scenario: Retry before streaming
- **WHEN** the same admitted document retries an unanswered connect within its initial-consumer budget and before frame traffic starts
- **THEN** a fresh request sequence for the bound epoch can finish negotiation without attaching another consumer, renewing the initial deadline or delivering a response from the superseded attempt

#### Scenario: Connect after streaming begins
- **WHEN** a connect is sent after the admitted document has started valid mesh frame traffic
- **THEN** it is refused without resetting that consumer's frame sequence or active-consumer deadline

#### Scenario: Same-address reload
- **WHEN** the selected app reloads its exact address
- **THEN** the new document requires fresh admission and cannot reuse its predecessor's capability or geometry

#### Scenario: Same-document route change
- **WHEN** history navigation or fragment changes move the page away from its exact admitted route without replacing the script context
- **THEN** its admission is revoked and retained bridge handles cannot regain access on a return to the route

### Requirement: Published mesh transport preserves browser isolation
Published mesh SHALL use authenticated document-scoped bounded transport without wildcard CORS, browser-wide mesh access or weakened mixed-content or local-network policy. Blocked HTTPS-to-loopback traffic SHALL use the authenticated native page bridge rather than weaker browser settings. Pose and geometry limits, one in-flight plus newest pending work, deadlines, epoch checks and skeleton independence SHALL remain unchanged.

#### Scenario: Browser blocks local transport
- **WHEN** actual embedded-browser HTTPS or local-network policy blocks direct published-page requests to loopback
- **THEN** the admitted page exchanges the same bounded pose/geometry data through its authenticated host page bridge without permission bypasses

#### Scenario: Oversized or stalled bridge traffic
- **WHEN** mesh traffic is malformed, oversized, stale or stalled
- **THEN** it is refused or expires under finite existing limits without blocking app rendering, skeleton delivery or interaction

#### Scenario: Missing compatible runtime
- **WHEN** the published app has an older incompatible SDK, the mesh runtime is unavailable or admission fails
- **THEN** the app runs skeleton-only with neutral bounded status text and no automatic installation or provider substitution

#### Scenario: Published content needs network
- **WHEN** the selected published content is unavailable over the network
- **THEN** the package does not claim offline app-content availability even though its hand module remains local

### Requirement: Hard-linked packaged mesh runs from a private verified copy

When the only refusal of an installed packaged mesh runtime is that its files have more than one link, the host SHALL copy the inventoried runtime and supervisor into a per-user generation folder keyed by the exact manifest hash, verify the copy with the unchanged single-link and SHA-256 checks and execute only from the copy. Later starts SHALL reuse a copy that verifies.

#### Scenario: Install shared through hard links
- **WHEN** every packaged mesh file is a hard link into a deployment agent's store and all hashes match the manifest
- **THEN** the host copies the runtime once, verifies every copied file as single-link and reaches Ready from the copy

#### Scenario: Ordinary single-link install
- **WHEN** the installed runtime files each have one link
- **THEN** the host verifies and runs them in place without making a copy

#### Scenario: Linked tree with changed bytes
- **WHEN** a hard-linked runtime file does not match its manifest hash or the tree has an unexpected file
- **THEN** mesh fails with a skeleton-only reason and no copy is published or executed

#### Scenario: Copy reused or repaired
- **WHEN** a later start finds the generation folder verified, or finds it changed, linked or incomplete
- **THEN** it reuses the verified copy without copying, or rebuilds it once before launch and fails the mesh if that rebuild does not verify

#### Scenario: Copy path would exceed MAX_PATH
- **WHEN** the longest plain path of the published copy would exceed 259 characters
- **THEN** the host copies nothing, fails the mesh with a path-length cause in the host log and refuses the same way on later starts without copying

#### Scenario: Made copy fails verification
- **WHEN** a freshly made copy does not verify
- **THEN** the host records the failed generation and later starts of the same inputs fail with that cause without copying again

#### Scenario: Copy cancelled or out of time
- **WHEN** Stop, owner loss, a consumer watchdog or the copy allowance ends the copy
- **THEN** no generation is published, no processor starts and the next start begins a fresh copy

### Requirement: Packaged mesh failures reach the host log

The packaged host SHALL write every mesh failure, including failures on the background verification and launch thread, to its host log with the page reason and an internal cause, naming at most a package-relative file and never an absolute path or the gateway credential.

#### Scenario: Background verification fails
- **WHEN** verification refuses a runtime file after start returned a descriptor
- **THEN** host.log contains one `[mesh] Failed:` line with the reason and cause for that launch

### Requirement: Archived packaged mesh unpacks into the private verified copy

When `mesh.json` names a runtime archive, the host SHALL never run from the install. It SHALL check the archive's SHA-256, strict stored layout and every member against the manifest inventory while unpacking it into the per-user generation folder, publish by rename, verify the copy with the unchanged single-link and SHA-256 checks and run only from the copy.

#### Scenario: Archive install shared through hard links
- **WHEN** the install holds `mesh.json`, a matching `runtime.zip` and the supervisor, each hard-linked into an agent store
- **THEN** the host unpacks the archive once, verifies every copied file as single-link and reaches Ready from the copy

#### Scenario: Later start reuses the copy
- **WHEN** a later start finds a verified generation for the same manifest bytes
- **THEN** the host runs it without reading the archive

#### Scenario: Archive changed or malformed
- **WHEN** the archive digest, a member's CRC or SHA-256, the member set or the stored layout does not match the manifest, or the install has an extra file
- **THEN** mesh fails with a skeleton-only reason and a logged cause, and no generation is published

#### Scenario: Not enough disk space
- **WHEN** the copy volume has less free space than the runtime to unpack or copy plus a fixed margin, for an archive or a hard-linked loose install
- **THEN** the host writes nothing, fails the mesh with a disk-space cause and retries on the next start

#### Scenario: Prerequisite of an archived runtime
- **WHEN** an archived mesh declares a prerequisite
- **THEN** its prerequisite store reads the runtime files only from the copy a mesh run verified, waiting cancellably until then, and fails with `integrity` only when a still-current run cannot verify the copy

#### Scenario: Stopped run leaves the prerequisite waiting
- **WHEN** a mesh run is stopped or retired, for example by a page reload, before its copy is verified
- **THEN** the prerequisite store keeps waiting, and the next run's verified copy lets its check and the mesh's prerequisite snapshot complete

#### Scenario: Runtime file named like the archive
- **WHEN** an archived runtime's inventory has a file named `runtime.zip` or `mesh.json` in any case
- **THEN** Build refuses to write the archive, the package gate refuses the member and the host refuses the manifest

#### Scenario: Unpack cancelled
- **WHEN** Stop, page retirement, a watchdog or the allowance ends the unpack
- **THEN** no generation is published, no processor starts and the next start unpacks again

#### Scenario: Unpack progress
- **WHEN** the host unpacks and then verifies the copy
- **THEN** the page mesh state reports increasing progress with step `runtime`, and a failure clears it

#### Scenario: Loose-file package
- **WHEN** `mesh.json` names no archive
- **THEN** the host verifies and runs the loose runtime in place, or through the private copy when it is hard-linked, as before

### Requirement: The mesh loading bar never goes back

The host SHALL report one mesh preparation value that only rises: its own runtime work fills a first share of the bar (unpacking and verifying an archive, verifying a reused copy, or making a private copy), and the processor's reports fill the rest. A report below the bar SHALL be ignored with its step; a report without a value SHALL keep the bar and take its step. The panel's own run SHALL apply the same guard.

#### Scenario: Processor reports fall back
- **WHEN** the processor reports 0.6 for models and then 0.2 for assets
- **THEN** the bar stays at the value for 0.6 with the step models

#### Scenario: First start from the archive
- **WHEN** a package starts its runtime from the archive for the first time
- **THEN** the bar fills its runtime share, then maps the processor's reports into the rest, never moving back

### Requirement: Hand processing separates replay and wall safety clocks

Admitted hand capture/sample/support ages and mesh pose association SHALL follow mapped replay time. Correction CPU, transport/worker deadlines and original mesh dispatch-age admission SHALL retain wall time. Source/timeline/geometry/settings changes SHALL fence correction history, identity associations and late fits/topology. Optional mesh failure SHALL not block input consumption or authorize dropped hand observations.

#### Scenario: Late result while input is paused
- **WHEN** replay time freezes while a correction/mesh operation exceeds its wall safety allowance
- **THEN** frozen input does not make that work timely, revive a retired result or count mesh rendering as input ACK

#### Scenario: Geometry versus appearance
- **WHEN** geometry changes or only appearance changes during replay
- **THEN** changed geometry safely resets temporal input/contact/mesh state while appearance-only edits retain compatible processing and acquisition

#### Scenario: Mesh disabled or unavailable
- **WHEN** the current layer is None, unavailable or follows its ordinary failure path
- **THEN** skeleton replay and its consumer acknowledgements remain truthful without selecting another processor or re-acquiring input

### Requirement: Constraints module

The core module `core/constraints` SHALL declare `post-filter` and fix bone orientations on the joints it is given. The wrist, the knuckles and the thumb base SHALL stay where they were, and joint positions SHALL keep the incoming bone lengths. A plugin declaring `post-filter` SHALL be refused.

#### Scenario: Sideways and backward bends
- **WHEN** Constraints runs on the rig recording after Off or after Smoothing
- **THEN** at most 0.5 percent of finger joints have a side angle over 15 degrees, none bends its end joint backward past 20 degrees, none spreads past 30 degrees, and at most 10 percent have an end joint more than 30 degrees from two thirds of the middle joint's bend

#### Scenario: Fingertips stay put
- **WHEN** Constraints runs on the same recording
- **THEN** fingertips move a median of at most 2 mm and a 95th percentile of at most 6 mm from the incoming joints

#### Scenario: Left hand
- **WHEN** a hand is mirrored and its handedness is left
- **THEN** Constraints returns the mirror of the right hand's answer, thumb included

#### Scenario: Unknown side
- **WHEN** a hand's handedness is unknown
- **THEN** Constraints leaves its joints as measured

#### Scenario: Failure
- **WHEN** Constraints throws, runs over the 2 ms allowance or fails three times
- **THEN** the hand shows as if the layer were Off, and the third failure keeps it off until reset

### Requirement: Constraints frames and rotations

Each finger SHALL be solved in a frame made from the palm frame turned by that finger's own MCP spread and flex, never from its bent bones, and the thumb frame SHALL be the palm frame with a fixed opposition turn. A finger with an unmeasured joint and a hand with an unmeasured palm SHALL keep their incoming joints. The module SHALL return 21 unit rotations per hand, which the runtime keeps.

#### Scenario: Unmeasured joint
- **WHEN** one joint of a finger was not measured
- **THEN** that finger keeps its incoming joints and the other fingers are still solved

#### Scenario: Rotations
- **WHEN** Constraints solves a hand
- **THEN** each of the 21 rotations is a unit quaternion whose hinge axis is square to its bone

### Requirement: Optional joint frames for mesh processors

A v2 mesh processor MAY declare the capability `joint-frames-v1` to receive, per hand, 21 unit quaternions in the keypoints' space whenever the final output of the hands layer chain has them, whichever layer supplied them, and never by naming a layer. A gateway SHALL answer it only to a consumer that offered it and relay it only to a processor that declared it; every other pairing SHALL receive exactly the frames it received before.

#### Scenario: Declaring processor behind an offering consumer
- **WHEN** a processor declares `joint-frames-v1`, the consumer offers it and the layer chain's final output has frames
- **THEN** each hand of a frame carries `jointFrames` with 21 finite unit quaternions beside its keypoints

#### Scenario: Older consumer or undeclaring processor
- **WHEN** the consumer does not offer the capability or the processor does not declare it
- **THEN** the negotiation answer omits it and no frame relayed to the processor carries `jointFrames`

#### Scenario: No layer supplies frames, or hand left as measured
- **WHEN** no layer supplies frames, the supplying layer is latched off, or the chain left a hand as measured (unknown side or unmeasured palm)
- **THEN** that hand's frame carries no `jointFrames`, no identity quaternions are invented, and a declaring processor still fits the hand from keypoints without a fallback

#### Scenario: Malformed joint frames
- **WHEN** a frame carries a field that is not 21 finite unit quaternions
- **THEN** the native packaged gateway rejects the whole frame as malformed and the processor never receives it

#### Scenario: Unknown or surplus native manifest capability
- **WHEN** a packaged manifest lists a capability name the host does not know, or more than four names
- **THEN** the host refuses the manifest before starting a processor

### Requirement: Skeleton layers run together

Enabled skeleton layers SHALL activate and be delivered as one stack that live consumers apply and acknowledge together, with the stack's key naming every layer. Hands and managed apps SHALL run the same stack in the same order. A stack of one layer SHALL behave as a single correction did before.

#### Scenario: Both layers delivered
- **WHEN** Smoothing and Constraints are enabled and a run starts
- **THEN** the run receives both layers, status reports applied only after the stack is applied, and the corrected skeleton equals Smoothing's output passed through Constraints

#### Scenario: One layer switched off
- **WHEN** one of two layers is switched off during a run
- **THEN** only that layer stops and the other keeps running as the same stage; tracked hands restart once, as at any layer change, and editing the values of a built-in layer resets nothing, while a workspace plugin layer restarts tracked hands on every edit

### Requirement: Build omits every skeleton layer

Packaging, native export and publication SHALL leave out every enabled skeleton layer, and the Build report SHALL name each omitted layer and state that the packaged app runs without them.

#### Scenario: Build with two layers selected
- **WHEN** a Hand app is packaged with Smoothing and Constraints enabled
- **THEN** Build proceeds without correction and its report names both layers

### Requirement: Optional thumb rest reference for mesh processors

Within `joint-frames-v1`, a hand MAY carry a `thumbRestFrame` alongside its `jointFrames` only when the final pose supplies meaningful posed thumb frames and the side is known. The finite unit quaternion rotates the neutral thumb frame into wrist-local space. Its X is the signed hinge axis, Y points along the neutral first thumb bone, and Z is X cross Y. The frame SHALL NOT identify a supplying layer or change any keypoint.

#### Scenario: Solved thumb
- **WHEN** a hand's final pose supplies a thumb rest reference and posed frames after successful negotiation
- **THEN** the relayed hand packet carries the rest quaternion and the 21 joint frames for that pose
- **AND** applying the wrist frame after the rest quaternion yields the neutral thumb basis in keypoints space
- **AND** thumb joints 1 through 3 carry posed X hinge axes and Y bone directions, and joint 4 repeats joint 3

#### Scenario: Mirrored pose
- **WHEN** a solved hand is mirrored and solved for the opposite side
- **THEN** the rest and posed frames preserve the physical direction of positive thumb bending on both sides

#### Scenario: Unsolved or unavailable thumb
- **WHEN** the current final pose has no solved thumb frames or the source does not supply a thumb rest reference
- **THEN** the packet omits `thumbRestFrame`, including after a previous pose supplied it, and the processor retains its existing thumb fit

#### Scenario: Mixed versions and optional relay
- **WHEN** a consumer offers `thumbRestFrames: true` and a gateway answers it alongside `joint-frames-v1`
- **THEN** the consumer may send the rest reference and the gateway relays it only to a processor that declared `joint-frames-v1`
- **AND** without the offer and answer no new field is delivered to the processor and the original frame exchange continues unchanged

#### Scenario: Malformed rest reference
- **WHEN** a frame contains a `thumbRestFrame` that is not a finite unit quaternion, or its hand lacks joint frames or a known side
- **THEN** both gateways reject the frame before processing

### Requirement: Managed mesh view recovers from an idle frame gap

An active managed owner's mesh gateway SHALL remain available when its view stops sending frames. A stale view SHALL recover on a valid frame or Retry without changing the owner, credential or selected processor. Ending the owner SHALL still retire its gateway and credentials.

#### Scenario: Rendering resumes after a gap
- **WHEN** a managed app pauses mesh frames long enough to make its view stale and then resumes with a valid frame
- **THEN** the same gateway accepts the frame and the view returns to Ready

#### Scenario: Retry while the owner remains active
- **WHEN** Retry is requested for the active owner's stale view
- **THEN** the view leaves the stale failure without replacing its gateway or changing the selected processor

#### Scenario: Retry after owner retirement
- **WHEN** Retry names a gateway whose owner has ended
- **THEN** the request is rejected and the gateway and credentials remain retired

### Requirement: The SDK mesh consumer retries an unanswered connection
A standard SDK mesh consumer whose connection attempt gets no reply within its two-second limit, or fails before any reply, SHALL try again with the same consumer epoch until an attempt connects or the consumer closes. The first retry SHALL follow at once and later ones after pauses of at most five seconds. A gateway reply SHALL end the attempts, including a refusal or a negotiation the consumer cannot use. A local page-bridge deadline is not a gateway reply.

#### Scenario: First connection reply arrives late
- **WHEN** a managed gateway handles a consumer's first connection but its reply reaches the consumer after the two-second limit
- **THEN** the consumer connects again with the same epoch, the gateway accepts it and the consumer's hand frames reach the gateway

#### Scenario: Published bridge reply arrives late
- **WHEN** the packaged gateway handles an admitted page's first mesh connect but the bridge does not deliver the reply within two seconds
- **THEN** the page retries with the same epoch, exchanges hand frames for validated geometry and draws the mesh without reloading or interrupting skeleton input

#### Scenario: Gateway refuses or cannot negotiate
- **WHEN** the gateway answers a connection with a refusal or a negotiation the consumer cannot use
- **THEN** the consumer stays skeleton-only and sends no further connection attempt

#### Scenario: Consumer closes while waiting to retry
- **WHEN** the consumer closes after a failed attempt and before its next one
- **THEN** it sends no further connection attempt
