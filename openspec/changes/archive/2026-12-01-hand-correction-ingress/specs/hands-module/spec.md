# Spec Delta

## MODIFIED Requirements

### Requirement: Live viewport shares applied app semantics

Session frames SHALL pass through the same validated applied profile, canonical ingress, selected correction policy, gestures, scene mapping and standard drawing as managed apps. Off SHALL retain default filtering exactly. Geometry SHALL apply once. Committed edits SHALL distinguish persistence from session application and retain the running source. There SHALL be no Apply button; unfinished or invalid edits SHALL NOT change live input.

#### Scenario: Same frame and profile
- **WHEN** Hands and an app process equivalent source frames, clocks and applied profiles
- **THEN** their processed hand positions, size, gestures and standard appearance agree without a second geometry transform

#### Scenario: Apply while holding
- **WHEN** changed geometry is committed immediately during pinch or drag
- **THEN** shared SDK cleanup releases the hold without click, clears old filter state and acknowledges the new session-bound profile only after application
- **AND** an appearance-only commit changes drawing without releasing that hold or altering acquisition

#### Scenario: Delivery fails after save
- **WHEN** profile persistence succeeds but the viewport does not acknowledge application
- **THEN** Hands says saved but live delivery failed rather than Applied, and retains the last valid applied snapshot

#### Scenario: Correction mode agrees
- **WHEN** Hands and an app use the same preset and correction policy
- **THEN** neither consumer introduces a private smoothing, prediction or correction override

### Requirement: Viewer display menu

DISPLAY SHALL offer independent skeleton/mesh visibility and opaque mesh color/brightness. Managed apps SHALL receive acknowledged run-bound drawing overrides without changing profiles, browser preferences, acquisition, gestures or layer settings. Idle preferences and scene controls SHALL stay browser-local. Correction SHALL add a viewer-only Raw skeleton checkbox for a faint provider overlay, never affecting app drawing, adjustments or layer execution.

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
- **WHEN** correction is enabled and Raw skeleton is checked
- **THEN** Hands draws the matched raw provider capture faintly behind the corrected skeleton with the same user transform and scene mapping
- **AND** raw overlay joints never feed interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

### Requirement: No generated or laboratory modes

Hands SHALL NOT expose fixtures, browser hand-landmark acquisition, general surface inspection, two-view fusion or benchmarks. Fixture and laboratory benchmark/comparison code/tests SHALL remain removed; the live raw/corrected overlay SHALL NOT create a laboratory mode. Browser landmark/fusion source SHALL stay unwired for a future provider, preserving calibration/recording dependencies. Synthetic SHALL remain an ordinary installed provider choice, never a preview/fallback.

#### Scenario: Hands opened idle
- **WHEN** Hands opens without a live provider session
- **THEN** no generated hand, fixture action or automatic Synthetic choice appears

#### Scenario: Mixed dependency removed
- **WHEN** obsolete laboratory code shares a helper with calibration or recording compatibility
- **THEN** the required helper remains independently usable without importing the removed engine

## ADDED Requirements

### Requirement: Existing-style correction layer controls

Hands SHALL expose Off or an available correction using the existing single-choice layer picker, layer card, on/off switch, remove action and declared setting controls before mesh. Saves SHALL be quiet and immediate on finished edits. Failure SHALL use existing inline state and Retry, not a new message/control type. No timeout, smoothing-mode, stage-order or fallback tuning controls SHALL be added.

#### Scenario: Add or disable a correction
- **WHEN** the person picks a correction or switches its layer off
- **THEN** only the active editor's correction choice changes, persisted to its preset when idle or kept as a temporary override during a managed run
- **AND** unfinished source/adjustment edits remain untouched

#### Scenario: Experimental choice
- **WHEN** the correction picker lists the built-in capture-only refiner
- **THEN** the label clearly identifies it as experimental and it is not automatically enabled

#### Scenario: Failed corrector
- **WHEN** repeated execution failures latch a correction off
- **THEN** the existing-style layer state identifies failure and offers explicit Retry while raw skeleton input continues

### Requirement: Presets include independent correction state

Preset operations SHALL include correction selection, enabled state and module settings. Reset SHALL restore declared settings without changing correction, source or mesh identities. Managed apps SHALL start from their launch correction snapshot; subsequent edits SHALL remain run-only and be discarded on Stop without writing presets. Hands sessions SHALL follow their editor's applied preset.

#### Scenario: Duplicate and edit
- **WHEN** a preset with correction is duplicated and the copy is edited
- **THEN** the original preset and consumers bound to it retain their own correction values

#### Scenario: Reset current preset
- **WHEN** Reset to defaults is chosen
- **THEN** declared correction settings return to defaults while selected correction, source and mesh identities remain intact
