## ADDED Requirements

### Requirement: Advanced runtime settings fold within their section

A plugin's runtime setting MAY set `advanced: true`. Its settings card on the Plugins and Settings pages SHALL draw such settings in a collapsed Advanced disclosure at the end of their own section, after that section's other fields and with no divider line above it, with their fields in the card's columns once opened. A change to a folded field SHALL save at once like any other runtime setting.

#### Scenario: A tracker folds two fields
- **WHEN** a plugin marks its calibration path and interaction area advanced and declares them among its Tracking fields, before its Cameras section
- **THEN** its card shows Tracking's other fields, then a closed Advanced disclosure holding the two fields with no divider line above it, then the Cameras heading, with no Advanced heading

#### Scenario: A folded field is changed
- **WHEN** a person opens Advanced and changes the calibration path
- **THEN** the plugin's runtime settings store the new path, as they would for an unfolded field
