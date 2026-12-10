# Spec Delta

## ADDED Requirements

### Requirement: Recorded input in the running Hands session

An explicitly running compatible standalone Hands session SHALL advertise the shared recorded input capability only after its owning consumer acknowledges support. Recorded frames SHALL replace realtime before the existing shared processing, using current profile, correction, filters, interaction and mesh. The session, provider selection, camera/scene and viewport SHALL remain unchanged.

#### Scenario: Current profile differs from capture
- **WHEN** a v2 raw recording is played into a running Hands session with nonidentity current adjustments and enabled correction/mesh
- **THEN** the current configuration processes recorded input with geometry applied once, without loading captured settings or a legacy replay view

#### Scenario: Hands page open without a session
- **WHEN** Hands is open but no explicit compatible session is running
- **THEN** it advertises no eligible recorded-input target and Play starts no acquisition

#### Scenario: Hands controls a managed app
- **WHEN** a managed app owns hand processing instead of a standalone Hands session
- **THEN** the Hands-only adapter does not impersonate that app or start a second preview target, and managed preset locking remains unchanged

### Requirement: Hands playback control stays in the global drawer

The embedded recorder SHALL use the existing single Recordings transport for selected v2 playback and acknowledged position/range state. Hands SHALL NOT gain another recorder section, viewport or layer chooser. Selection changes SHALL release the former source before selecting another clip without automatic Play; transport Stop SHALL not stop Hands.

#### Scenario: Selection changes during playback
- **WHEN** the person selects another recording while one owns input
- **THEN** the old source is safely released first, the new selection is singular and no new clip starts automatically

#### Scenario: Target Pause and drawer Stop
- **WHEN** Pause freezes recorded input and the person then presses drawer Stop
- **THEN** the recorded state clears without unpausing or stopping Hands and no cached realtime pose appears

## MODIFIED Requirements

### Requirement: Session-bound optional mesh viewport

An explicit Hands session SHALL feed copies of its final sampled pose to optional mesh and draw through shared SDK drawing and compensation. Admitted v2 input SHALL use the same current mesh; idle navigation and legacy replay SHALL not create a live mesh consumer. Geometry, identity, source/timeline and settings retirement SHALL fence old output. Stop, stale/empty input, failure and disposal SHALL clear mesh.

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
- **WHEN** admitted v2 input replaces live input, seeks, changes range or returns to realtime
- **THEN** old source/timeline mesh associations and held fits clear before replacement input and delayed results cannot draw even when hand IDs repeat

#### Scenario: Recorded input Pause
- **WHEN** admitted v2 input is paused
- **THEN** mesh pose/support ages follow the frozen input clock while transport and original dispatch-age safety still use wall time, without repeated inference merely to redraw
