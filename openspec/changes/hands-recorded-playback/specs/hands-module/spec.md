# Spec Delta

## ADDED Requirements

### Requirement: Current-session hands-only replay target

Only an authenticated explicitly running standalone Hands consumer that acknowledges replay support SHALL register hands-kind eligibility. Recorded input SHALL enter before current correction/geometry/filter/interaction/mesh without legacy replay mode or captured profile authority. Current view, settings and acquisition SHALL remain. Idle or managed-owned Hands SHALL NOT register another target or start hardware.

#### Scenario: Current settings differ from capture
- **WHEN** a v3 hand track or supported v2 clip is played in the running standalone session
- **THEN** its current correction/filter/geometry/view apply once and no recorded preset replaces them

#### Scenario: No standalone owner
- **WHEN** Hands is idle, controlled by a managed app or its owning document lacks support
- **THEN** this adapter offers no target and Play cannot start a second acquisition or impersonate the managed app

#### Scenario: Control during paused rendering
- **WHEN** the renderer is paused while an adoption/reset/release command arrives
- **THEN** the serialized consumer handles it with exact current ACKs independently of animation frames

### Requirement: Causal hand reconstruction and paused display

Hand capture/sample/support/interaction time SHALL follow shared replay time; wall safety deadlines SHALL remain independent. Seek SHALL use the accepted causal one-second prefix, at most 2,000 observations/five wall seconds, suppressing historical actions/drawing/mesh. Pause SHALL freeze drawn hand/hold without new inference or aging. This approximation SHALL NOT define digital state reconstruction or app rewind.

#### Scenario: Seek preview before In or inside a gap
- **WHEN** a reset to position P needs causal hand history
- **THEN** only available events from max(0,P-1000ms) to P initialize processing, including before In when needed, with no future pose or unsupported stale hold

#### Scenario: Confirmed clock with stopped rendering
- **WHEN** drawing stops but replay is active or a remote Pause is being acknowledged
- **THEN** SDK aging/sampling follows confirmed common-clock positions outside RAF, never a speculative second clock past Pause, and repeated frozen positions do not infer new input

#### Scenario: Warm-up limit exceeded
- **WHEN** count or wall allowance is exceeded
- **THEN** seek fails visibly rather than truncating history or claiming full-history equivalence

#### Scenario: Minute-long Pause and exact comparison
- **WHEN** replay pauses or an exact comparison is needed
- **THEN** input time/pose/hold stay frozen during Pause, and exact comparison plays In/Out continuously rather than treating seek as exact app-state reconstruction

### Requirement: Visible contact re-arming after discontinuity

Hand adoption, seek/range reset and live return SHALL initialize per-hand/per-target activation barriers. Pinch/grab SHALL need visible neutral then closing; volume SHALL need full visible exit then eligible re-entry; poke SHALL need front-side retraction against the unshifted physical surface then approach. Warm-up, stale/missing/repeated samples and elapsed wall time SHALL NOT arm contacts or generate activation.

#### Scenario: First visible open hand already overlaps volume
- **WHEN** enough points initially overlap while pinch/grab are false
- **THEN** no start/press/click occurs until later visible full exit beyond release hysteresis and subsequent eligible re-entry

#### Scenario: Penetrating or modal poke
- **WHEN** the first pose touches, penetrates or starts behind a modal sheet
- **THEN** only later visible front-side retraction and approach re-arms, never lateral escape or a shifted modal surface alone

#### Scenario: Hidden history and reused identity
- **WHEN** warm-up was neutral, tracking briefly vanishes, one capture repeats or a numeric hand ID is reused
- **THEN** no old armed state transfers and a later valid visible observation must establish each hand/target's evidence

#### Scenario: Missing or held measurement evidence
- **WHEN** an apparent exit, neutral gesture or re-entry has missing, unsupported or stale relevant joint observations
- **THEN** it cannot re-arm or activate, including after an earlier valid exit; later measured visible evidence remains eligible without changing unrelated ordinary-live policy

#### Scenario: Later ordinary interaction
- **WHEN** valid visible re-arm evidence precedes an eligible later capture
- **THEN** normal mapped thresholds, hysteresis, modal behavior and eventual release/click work without permanent contact suppression or pose mutation

## MODIFIED Requirements

### Requirement: Session-bound optional mesh viewport

An explicit Hands session SHALL feed copies of its final sampled pose to optional mesh and draw through shared SDK drawing and compensation. Admitted recorded hand tracks SHALL use that current mesh; idle navigation and legacy replay SHALL not create a live mesh consumer. Geometry, identity, source/timeline and settings retirement SHALL fence old output. Stop, stale/empty input, failure and disposal SHALL clear mesh.

#### Scenario: Final sampled pose is dispatched
- **WHEN** an active session receives frames under nonidentity global size/offset and the mesh service is ready
- **THEN** the processor receives the same adjusted, filtered, sampled pose used by the viewport and interaction, with observation provenance and no second adjustment

#### Scenario: Live None or plugin replacement
- **WHEN** None, another plugin or changed settings are committed during Hands acquisition
- **THEN** old-generation geometry retires immediately, contained processing is configured or replaced safely and skeleton filters and held interactions are unchanged

#### Scenario: Mesh and skeleton switches are independent
- **WHEN** post-processing is enabled with any combination of Joints and Bones switches
- **THEN** valid mesh is shown independently and those switches alone govern skeleton components, including during preparation or mesh failure

#### Scenario: Discontinuity and disposal
- **WHEN** a geometry profile changes, input becomes stale/empty, or Stop/failure/disposal retires the session
- **THEN** old mesh and drawing evidence clear before the next render and late replies cannot reattach geometry to a replacement session

#### Scenario: Appearance changes while holding
- **WHEN** only appearance changes during a held interaction
- **THEN** mesh colour and skeleton appearance update without releasing the hold, restarting acquisition or invalidating compatible topology

#### Scenario: Recorded Pause and timeline replacement
- **WHEN** hand input pauses or switches source/timeline
- **THEN** paused sampled pose ages freeze while wall dispatch-age safety remains, and replaced fits/topology cannot draw even when hand IDs repeat
