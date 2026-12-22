## ADDED Requirements

### Requirement: Render and Tracking tooltips say what each setting does

The Render, fps and Tracking, fps steppers SHALL each carry a tooltip. Render's SHALL say it is the lowest page frame rate Sync render may cut to, a floor and not a target. Tracking's SHALL say it is the tracking fps below which Sync render acts and that a value above 58 counts as reached at 58 fps. Neither SHALL read as part of one 60 fps budget.

#### Scenario: Render tooltip
- **WHEN** a person hovers Render, fps
- **THEN** the tooltip says Sync render may cut the page frame rate down to it and no lower

#### Scenario: Tracking tooltip
- **WHEN** a person hovers Tracking, fps
- **THEN** the tooltip says Sync render acts only while busy tracking runs below it, and that Render and Tracking do not add up to one 60 fps budget
