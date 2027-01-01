## MODIFIED Requirements

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings. Idle preferences and scene controls SHALL stay browser-local. One Skeleton choice SHALL draw the final skeleton, after every layer that is on, and only it and the mesh SHALL affect app drawing. The Display tab's Skeleton heading switch and the Display box's Skeleton checkbox SHALL be the same choice.

#### Scenario: Hiding the skeleton
- **WHEN** Skeleton is unchecked, or its heading switch is turned Off, while a mesh runs
- **THEN** only mesh drawing remains in the viewer, saved joint/bone settings stay unchanged, the other control follows, and an owning managed app receives the same independent runtime visibility override

#### Scenario: Mesh hidden with skeleton visible
- **WHEN** the active mesh is unchecked while skeleton stays checked during a desktop run
- **THEN** the app hides mesh drawing while preserving skeleton drawing and input
- **AND** rechecking restores valid mesh drawing independently of skeleton visibility

#### Scenario: Fresh mesh after hiding
- **WHEN** new valid geometry arrives while runtime mesh visibility is off
- **THEN** it stays hidden and retired messages cannot undo current visibility

#### Scenario: Drawing and saved profile independence
- **WHEN** visibility, mesh color or brightness change while an app runs
- **THEN** saved portable profiles and browser drawing preferences stay unchanged and the override disappears when that app stops

#### Scenario: Raw comparison
- **WHEN** a skeleton layer card's Show: Input skeleton is checked
- **THEN** Hands also draws what that layer receives, the tracked frames for the first layer that is on and the first layer's output for the next, sampled at the same display moment as the final skeleton and without the pinch/grab indicator
- **AND** the input skeleton is drawn only in the viewer, is saved per browser and never in a preset, is greyed while its layer is Off, and never feeds interaction, gestures, mesh or apps

#### Scenario: Raw comparison unavailable
- **WHEN** the layer is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale input/final pair is drawn

#### Scenario: Corrective colour
- **WHEN** the person picks a colour with a skeleton layer card's swatch
- **THEN** only that layer's skeleton joints and bones change colour in Hands, and the choice is remembered in this browser for that layer
- **AND** Smoothing defaults to orange and Constraints to violet, so no two layers share a colour

#### Scenario: Layers add no row
- **WHEN** Smoothing, Constraints or a mesh layer is added
- **THEN** the Display tab gains no checkbox or switch

#### Scenario: Mesh unchecked in Display
- **WHEN** a mesh layer is running and its Display checkbox is cleared
- **THEN** the mesh disappears from the viewport and stays hidden while frames arrive

### Requirement: Grouped Display box

The viewport's Display box SHALL list, with no group headings, Skeleton and then the active mesh layer by its short name (its label without a trailing Hand mesh, such as SOMA or MANO) followed by the layer's state badge, whose space is always reserved so the box keeps one width as states come and go; the full layer name SHALL remain in the hover text. The Skeleton row's hover text SHALL name the chain it draws, such as the tracker after Smoothing.

#### Scenario: A tracker with SOMA
- **WHEN** a tracker is the provider and SOMA hand mesh is the active layer
- **THEN** Display shows Skeleton and SOMA, with no headings

#### Scenario: Mesh prerequisite missing
- **WHEN** the mesh layer's prerequisite is not installed
- **THEN** its row is greyed and unchecked with the Prerequisite badge at its right

### Requirement: Display rows carry their states

Each Display row SHALL be a shaded band across the card with its state badge at the right edge: the skeleton row shows tracking (Running in green while hands are tracked, No hands in grey, Waiting, Stalled or Dropped in yellow) while a session runs, and the mesh row always shows its layer state (Running in green, Ready in grey, Preparing or Starting in yellow, Failed in red). The layer card SHALL show Ready in grey as well.

#### Scenario: Session running without hands in view
- **WHEN** a Hands session runs and no hands are seen while SOMA is ready
- **THEN** the run control reads Running, the skeleton row shows No hands and the mesh row shows Ready in grey

### Requirement: Compact collapsed Display box

Collapsing the Display box SHALL keep its title row and its checkboxes with their names, without state badges, row bands or a count, so the person can still toggle what is drawn.

#### Scenario: Collapsed Display
- **WHEN** the person collapses Display
- **THEN** it shows the Skeleton and mesh checkboxes with their names only, and expanding restores the badges

## ADDED Requirements

### Requirement: Layer card controls

A layer card's switch SHALL show On or Off after it, and its remove button SHALL be a bin icon, named Remove layer, grey at rest and red on hover, removing at once and keeping the layer's settings for a re-add.

#### Scenario: A card's header
- **WHEN** a layer card is shown
- **THEN** its switch reads On or Off and its remove button is the bin
