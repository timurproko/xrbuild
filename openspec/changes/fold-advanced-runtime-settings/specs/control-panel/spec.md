## ADDED Requirements

### Requirement: Advanced runtime settings fold last

A plugin's runtime setting MAY set `advanced: true`. Its settings card on the Plugins and Settings pages SHALL draw such settings after every other section, in a collapsed Advanced disclosure below a divider, whatever `section` they name, with their fields in the card's columns once opened. A change to a folded field SHALL save at once like any other runtime setting.

#### Scenario: A tracker folds two fields
- **WHEN** a plugin marks its calibration path and interaction area advanced and declares them between its Tracking and Cameras fields
- **THEN** its card shows Tracking, then Cameras, then a closed Advanced disclosure holding the two fields, with no Advanced heading

#### Scenario: A folded field is changed
- **WHEN** a person opens Advanced and changes the calibration path
- **THEN** the plugin's runtime settings store the new path, as they would for an unfolded field
