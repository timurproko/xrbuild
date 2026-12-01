## MODIFIED Requirements

### Requirement: Viewer reference scene

The viewer SHALL offer only Grid, Axes and Object in View. Grid SHALL be an endless plane at z = 0, Axes SHALL be a bottom-left orientation widget, and Object SHALL be the centre test object. No monitor frame or monitor/custom-resolution selector SHALL remain. Hands SHALL be drawn in physical screen-relative coordinates; Transform offset changes only what apps receive. Left drag SHALL orbit, middle drag pan and right drag zoom, without smoothing. Reset SHALL restore the default hand workspace. Older resolution preferences and unknown legacy monitor flags SHALL be harmless, without migrating or rewriting saved hand settings.

#### Scenario: Hands relative to the screen

- **WHEN** a Transform offset is set and a tracked hand is in front of the screen plane
- **THEN** the viewer draws the hand in its physical screen-relative position without applying the app Transform offset to its displayed position

#### Scenario: Existing monitor preferences

- **WHEN** Hands loads with old resolution preferences or saved settings containing extra legacy metadata
- **THEN** the page and remaining viewer controls work without a monitor overlay, and saved settings are not rewritten

### Requirement: Viewport starts uncluttered

The Hands viewport SHALL show the grid and axes by default; the test object SHALL start hidden until turned on from View. There SHALL be no Monitor option.

#### Scenario: Opening Hands

- **WHEN** the person opens the Hands page
- **THEN** the viewport shows the grid and axes only
