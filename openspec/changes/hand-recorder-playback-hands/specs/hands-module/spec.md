# Spec Delta

## ADDED Requirements

### Requirement: Recorded hand track in the running Hands session

An explicitly running compatible standalone Hands session SHALL advertise only the hands-kind adapter of the generic recorded-input capability after owning-consumer support ACK. Admitted hand input SHALL enter before existing current profile/correction/filter/interaction/mesh processing. Acquisition, provider selection, camera/scene and viewport SHALL remain unchanged; orbit and panel UI SHALL not be input tracks.

#### Scenario: Current profile differs from capture
- **WHEN** a v3 hand track or supported v2 hand recording is played with nonidentity current adjustments and enabled correction/mesh
- **THEN** the current configuration processes raw hand input with geometry once, without captured settings or a legacy replay view

#### Scenario: Hands page open without a session
- **WHEN** Hands is open but no explicit compatible session is running
- **THEN** it advertises no eligible recorded-input target and Play starts no acquisition

#### Scenario: Hands controls a managed app
- **WHEN** a managed app owns hand processing instead of a standalone Hands session
- **THEN** the Hands adapter does not impersonate that app or start another preview target, and managed preset locking remains unchanged

#### Scenario: Mixed clip contains mouse and keyboard
- **WHEN** Hands admits its supported hand track from a mixed recording
- **THEN** it keeps the common clip timeline, retains/reports unsupported tracks and does not inject them into orbit, settings, drawer or app controls

### Requirement: Hands playback control stays in the global drawer

The embedded Input recorder SHALL use the existing single Recordings transport for selected playback and acknowledged position/range state. Hands SHALL not gain another recorder section, viewport, track chooser or layer chooser. Selection changes SHALL release the former source before selecting another clip without automatic Play; transport Stop SHALL not stop Hands.

#### Scenario: Selection changes during playback
- **WHEN** the person selects another recording while one owns input
- **THEN** the old source is safely released first, the new selection is singular and no clip starts automatically

#### Scenario: Target Pause and drawer Stop
- **WHEN** Pause freezes recorded input and the person then presses drawer Stop
- **THEN** recorded state clears without unpausing or stopping Hands and no cached realtime pose appears

### Requirement: Hand clock and bounded causal seek warm-up

Hand processing, sampling, support ages, input loss and mesh source association SHALL use the shared mapped input clock; transport/CPU/dispatch-age deadlines SHALL use wall time. Hand seek SHALL use the accepted one-second causal warm-up, bounded to 2,000 observations/five wall seconds with outward events/drawing/mesh suppressed. This approximation SHALL not define digital checkpoint reconstruction.

#### Scenario: Seek in a long gap or before first hand capture
- **WHEN** position is reset without a current supported hand
- **THEN** only available causal hand history within its ordinary grace is usable and no pose or future sample is invented

#### Scenario: Warm-up exceeds its bound
- **WHEN** the one-second causal prefix exceeds its count or time allowance
- **THEN** the operation fails visibly rather than silently truncating history or claiming whole-history equivalence

#### Scenario: Exact comparison uses range playback
- **WHEN** an exact input comparison is needed instead of a seek preview
- **THEN** the selected In/Out range is played through continuously and the bounded seek preview is not claimed to reconstruct exact full-history or application state

#### Scenario: Hand Pause
- **WHEN** a hand track is paused for a minute
- **THEN** its input time/current drawn pose/mesh/hold freeze without new hand events or support aging, while wall safety deadlines remain active

### Requirement: Hand discontinuities cannot activate existing contacts

After hand adoption, source change, seek or range reset, activation SHALL require visible re-arming evidence per hand/target. Pinch/grab SHALL require neutral state before a later eligible closing edge; existing poke/volume contacts SHALL require exit or front-side retraction before eligible later re-entry. Warm-up, missing/stale hands and repeated capture samples SHALL not arm contacts or generate activation.

#### Scenario: Open hand appears inside an activating volume
- **WHEN** the first visible pose after adoption, seek or range reset has enough overlapping points to engage a volume while pinch/grab are false
- **THEN** it cannot start, press, click or activate until a later valid visible full exit beyond the release envelope and eligible subsequent re-entry

#### Scenario: Penetrating or modal poke
- **WHEN** a discontinuity places the fingertip touching, penetrating or behind a modal sheet
- **THEN** activation waits for visible front-side retraction relative to the unshifted physical surface and later eligible approach/press, not modal surface shifting or lateral escape behind it

#### Scenario: Hidden or repeated evidence
- **WHEN** warm-up is outside the target or rendering repeats an inside capture, briefly loses tracking or advances wall time
- **THEN** none clears the contact barrier or substitutes for a later valid visible exit/retraction observation

#### Scenario: Normal later interaction
- **WHEN** visible neutral/exit/retraction evidence is followed by eligible closing or contact re-entry
- **THEN** ordinary mapped-target thresholds, hysteresis, modal behavior and events work without permanent contact suppression or pose mutation

#### Scenario: Realtime return or reused identity
- **WHEN** a fresh live hand returns inside a contact region or reuses a hand ID after source switching
- **THEN** it cannot inherit another armed contact or activate from that discontinuity and follows the same shared oracle as the managed hand adapter

## MODIFIED Requirements

### Requirement: Session-bound optional mesh viewport

An explicit Hands session SHALL feed copies of its final sampled pose to optional mesh and draw through shared SDK drawing and compensation. Admitted recorded hand tracks SHALL use the same current mesh; idle navigation and legacy replay SHALL not create a live mesh consumer. Geometry, identity, source/timeline and settings retirement SHALL fence old output. Stop, stale/empty input, failure and disposal SHALL clear mesh.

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

#### Scenario: Recorded source or timeline changes
- **WHEN** admitted hand input replaces live, seeks, changes range or returns to realtime
- **THEN** old source/timeline mesh associations and held fits clear before replacement input and delayed results cannot draw even when hand IDs repeat

#### Scenario: Recorded hand Pause
- **WHEN** admitted hand input is paused
- **THEN** mesh pose/support ages follow the frozen input clock while transport and original dispatch-age safety still use wall time, without repeated inference merely to redraw
