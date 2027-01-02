## ADDED Requirements

### Requirement: Plugin controls stay usable during a background redraw

On Settings and Plugins, a background redraw SHALL keep a control that is in use, including its open dropdown, menu or dialog. A pending read SHALL leave the normal controls drawn with their last known values. After the interaction, the view SHALL show the latest saved values without losing the choice the person made.

#### Scenario: An inventory read answers while a dropdown is open
- **GIVEN** a person has opened a dropdown on a plugin card
- **WHEN** a background read requests a redraw and a different saved value has changed
- **THEN** the same dropdown stays open and the person can pick an item
- **AND** the changed value is shown after the dropdown closes, without overwriting it with the old value
