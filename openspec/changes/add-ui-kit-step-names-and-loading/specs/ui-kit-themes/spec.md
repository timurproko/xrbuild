## ADDED Requirements

### Requirement: Stepped sliders can name their steps

A stepped slider SHALL accept step names. The number of names SHALL set the number of steps, each name SHALL appear above its step with the chosen one in the theme accent, and the status SHALL read the chosen name. A stepped slider without names SHALL keep its step count status.

#### Scenario: Named steps
- **WHEN** a slider is made with the names Pose, Mesh and Both and its handle moves to the last step
- **THEN** it has three steps, its change event reports step 2 and its status reads Both

### Requirement: Dialogs can show loading progress

A dialog SHALL optionally show a progress bar, filled to a value from 0 to 1 or sweeping while indeterminate, drawn with the theme's slider track and fill styles. A dialog made not closable SHALL have no Close button and close only from code. Its body text SHALL be replaceable while open.

#### Scenario: Loading sheet
- **WHEN** a dialog made not closable with progress opens and its progress is set to 0.5
- **THEN** no Close button shows or accepts input, half the bar is filled and the dialog stays open until code closes it

### Requirement: The UI Kit scene's stepper can be replaced

The UI Kit scene SHALL accept a replacement for its bottom-left stepped slider with a title, step names, an initial step and a step callback, placed at the same position and length so the layout is unchanged. Without a replacement the scene SHALL keep its five-step slider.

#### Scenario: Replaced stepper
- **WHEN** an app renders the UI Kit scene with a stepper named Pose, Mesh and Both
- **THEN** that stepper stands where the stepped slider stood, every other control keeps its position, and choosing a step calls back with its index
