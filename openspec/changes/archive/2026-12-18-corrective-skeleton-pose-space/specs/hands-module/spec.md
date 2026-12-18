## MODIFIED Requirements

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings. Idle preferences and scene controls SHALL stay browser-local. A corrective layer SHALL add a viewer-only Corrective skeleton row beside the provider's skeleton row, never affecting app drawing, adjustments or layer execution.

#### Scenario: Hiding the skeleton
- **WHEN** Skeleton is unchecked while a mesh runs
- **THEN** only mesh drawing remains in the viewer, saved joint/bone settings stay unchanged, and an owning managed app receives the same independent runtime visibility override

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
- **WHEN** correction is enabled and both skeleton rows are checked
- **THEN** Hands draws the same tracked frames smoothed with correction Off, sampled at the same display moment as the corrected skeleton, with the preset's full appearance and without its pinch/grab indicator, and the corrected skeleton with the same appearance in the corrective colour, both with the same user transform and scene mapping
- **AND** the correction-Off comparison skeleton is filtered by a separate viewer-only SDK filter and never feeds interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

#### Scenario: Corrective colour
- **WHEN** the person picks a colour in the Corrective skeleton card
- **THEN** only the corrected skeleton's joints and bones change colour in Hands, the choice is remembered in this browser, and the default is yellow
- **AND** presets and app drawing stay unchanged

## ADDED Requirements

### Requirement: Corrective skeleton settings adjust live

The Corrective skeleton layer card SHALL show the engine's eight declared settings (palm steadiness, finger steadiness, responsiveness, prediction, bone length lock, palm rigidity, finger hinge and outlier rejection). A finished edit SHALL redraw the corrected skeleton within half a second without resetting tracked hands or learned lengths. Edits SHALL save to the current Hands preset when idle and stay run-only during a managed app run.

#### Scenario: Dragging a slider while hands are tracked
- **WHEN** the person drags a setting while a hand is tracked
- **THEN** the corrected skeleton changes within 0.5 s and the hand is not re-learned or briefly drawn raw

#### Scenario: Managed run
- **WHEN** a setting is edited while a managed app runs
- **THEN** the running app's correction changes and the saved preset stays unchanged
