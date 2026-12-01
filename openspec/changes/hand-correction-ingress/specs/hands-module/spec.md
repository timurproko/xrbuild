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

The viewer toolbar SHALL offer a Display multi-select after Reset, separated from it, listing Skeleton and the active post-processing mesh layer by name. With correction enabled it SHALL also offer a Raw skeleton checkbox for a faint provider overlay. Choices SHALL only affect viewer drawing, remembered in the browser, without changing saved adjustments or stopping a layer. Mesh color/brightness SHALL remain view-only and mesh opaque.

#### Scenario: Hiding the skeleton
- **WHEN** the person unchecks Skeleton while the mesh runs
- **THEN** the viewer draws only the mesh, and the saved joint and bone settings stay unchanged

#### Scenario: Raw comparison
- **WHEN** correction is enabled and Raw skeleton is checked
- **THEN** Hands draws the matched raw provider capture faintly behind the corrected skeleton with the same user transform and scene mapping
- **AND** raw overlay joints never feed interaction, gestures or mesh

#### Scenario: Raw comparison unavailable
- **WHEN** correction is Off, a frame is bypassed or its identity/configuration pairing is retired
- **THEN** no stale raw/corrected pair is drawn and the raw comparison does not imply correction succeeded

### Requirement: No generated or laboratory modes

Hands SHALL NOT expose fixtures, browser hand-landmark acquisition, general surface inspection, two-view fusion or benchmarks. Fixture and laboratory benchmark/comparison code and tests SHALL remain removed; the live raw/corrected drawing overlay SHALL NOT create a laboratory mode. Browser landmark/fusion source SHALL remain unwired for a future provider, with calibration and recording dependencies preserved. Synthetic SHALL remain only an ordinary installed provider choice, never a preview/fallback.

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
- **THEN** only that preset's correction choice changes, its settings remain saved and unfinished source/adjustment edits remain untouched

#### Scenario: Experimental choice
- **WHEN** the correction picker lists the built-in capture-only refiner
- **THEN** the label clearly identifies it as experimental and it is not automatically enabled

#### Scenario: Failed corrector
- **WHEN** repeated execution failures latch a correction off
- **THEN** the existing-style layer state identifies failure and offers explicit Retry while raw skeleton input continues

### Requirement: Presets include independent correction state

Preset add/duplicate/select/reset operations SHALL include correction selection, enabled state and per-module settings alongside existing values. Reset SHALL restore declared correction settings without changing its selected identity, the skeleton source or the independent mesh layer. A running app SHALL remain bound to its launch preset; the Hands session SHALL follow its editor's applied preset.

#### Scenario: Duplicate and edit
- **WHEN** a preset with correction is duplicated and the copy is edited
- **THEN** the original preset and consumers bound to it retain their own correction values

#### Scenario: Reset current preset
- **WHEN** Reset to defaults is chosen
- **THEN** declared correction settings return to defaults while selected correction, source and mesh identities remain intact
