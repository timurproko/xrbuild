## ADDED Requirements

### Requirement: Stepped sliders can name their steps

A stepped slider SHALL accept step names. The number of names SHALL set the number of steps, each name SHALL appear above its step with the chosen one in the theme accent, and the status SHALL read the chosen name. A stepped slider without names SHALL keep its step count status.

#### Scenario: Named steps
- **WHEN** a slider is made with the names Pose, Mesh and Both and its handle moves to the last step
- **THEN** it has three steps, its change event reports step 2 and its status reads Both

#### Scenario: Names below the track
- **WHEN** a stepped slider is made with its step names placed below
- **THEN** each name sits under its step, between the thumb and the title line, and the title keeps its row position

#### Scenario: Tapping a step
- **WHEN** a finger or the mouse taps a step dot on a stepped slider's track, away from the thumb
- **THEN** the thumb moves to that step without lifting into its held state, showing a touch ring or emitting grab, and dragging from the track does not move it

#### Scenario: Finger over a step
- **WHEN** a finger hovers or presses on a stepped slider's track
- **THEN** the touch ring sits on the centre of the nearest step dot rather than under the fingertip

### Requirement: Dialogs can show loading progress

A dialog SHALL optionally show loading progress: a bar in the theme's slider styles filled from its left edge to a value from 0 to 1, or a round turning spinner while progress is unknown. A dialog made not closable SHALL have no Close button and close only from code. Its body text SHALL be replaceable while open.

#### Scenario: Loading sheet
- **WHEN** a dialog made not closable with progress opens and its progress is set to 0.5
- **THEN** no Close button shows or accepts input, the left half of the bar is filled and the dialog stays open until code closes it

#### Scenario: Unknown progress
- **WHEN** a loading dialog's progress is unknown
- **THEN** a round spinner turns in place of the bar, and the bar returns empty from its left edge once progress is known

### Requirement: The UI Kit scene's stepper can be replaced

The UI Kit scene SHALL accept a replacement for its bottom-left stepped slider with a title, step names and their side, an initial step and a step callback, placed at the same position and length so the layout is unchanged. Without a replacement the scene SHALL keep its five-step slider. The scene MAY reveal its controls by flying them in from outside the view.

#### Scenario: Revealed controls
- **WHEN** an app renders the UI Kit scene with reveal on
- **THEN** each control starts outside the view along its direction from the centre and settles exactly in its place, one after another

#### Scenario: Stepper without drawn names
- **WHEN** the replacement stepper's names are hidden
- **THEN** no step names are drawn and its status line still names the chosen step

#### Scenario: Replaced stepper
- **WHEN** an app renders the UI Kit scene with a stepper named Pose, Mesh and Both
- **THEN** that stepper stands where the stepped slider stood, every other control keeps its position, and choosing a step calls back with its index
