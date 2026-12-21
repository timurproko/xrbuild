## ADDED Requirements

### Requirement: Complete standalone Hands takes at verified stop boundaries

A standalone Hands take SHALL save as complete after a normal Save or Max when the recorder verifies and drains its native publication frontier without input loss. It SHALL preserve the existing active-time and input bounds. Missing or invalid frontier evidence SHALL NOT be treated as a complete take.

#### Scenario: Save while valid publications are still in flight
- **WHEN** the person saves a standalone Hands take or it reaches Max with in-range raw publications still in flight
- **THEN** the saved file includes eligible observations through the verified boundary and reports complete without stopping or resetting Hands

#### Scenario: Observer loses the boundary
- **WHEN** the native drain is unsupported, fails or contains lost input
- **THEN** any usable saved prefix retains explicit incomplete integrity and no missing input is fabricated

### Requirement: Capture-created raw Hands takes use current processing

The recorder SHALL accept verified raw provider publications produced by its own Hands capture adapter, including earlier clips, through the ordinary Hands replay route. It SHALL apply the current layer chain once, without loading captured settings or treating processed output as raw input.

#### Scenario: Playback with active skeleton layers
- **WHEN** the person plays a verified capture-created Hands take while Smoothing or another skeleton layer is enabled
- **THEN** playback feeds raw observations through the current layer order without changing the preset or reopening acquisition

#### Scenario: Processed evidence presented as replay input
- **WHEN** a supported hand track reports a non-raw stage or an unrecognized fidelity
- **THEN** playback refuses it rather than processing it as captured raw input

### Requirement: Distinct position, trim and name interactions

The existing Recordings strip SHALL use the standard slider thumb for position and vertical In and Out handles centered across the same track line, with labels centered above them. The two marks SHALL identify the playable span without horizontal arms or a separate range bar. Position and trim SHALL remain independently operable at coincident positions. Take hover SHALL indicate row selection, not inline editing.

#### Scenario: Seek or trim at the same position
- **WHEN** the playhead coincides with In or Out and the person operates one control using the pointer or keyboard
- **THEN** seeking changes position without editing the saved range, and trimming changes the selected boundary without activating another control

#### Scenario: Take hover and explicit rename
- **WHEN** the person hovers over a take, then uses its explicit Rename action
- **THEN** hover highlights the row without an edit-field treatment or redundant title tooltip, and only Rename opens the shared name editor
