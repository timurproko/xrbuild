## MODIFIED Requirements

### Requirement: Switches and number steppers share a settings column

The panel SHALL lay out switches and number steppers (compact fields) two or three to one column of a settings grid, in equal cells, on every card that has them. Each run of consecutive compact fields SHALL fill as few columns as hold three each, filled evenly. A lone compact field and every dropdown, slider or text field SHALL keep a column of their own, and fields SHALL keep their order.

#### Scenario: Debug
- **WHEN** the person opens Runtime > Debug
- **THEN** Overlay and Close button share the column beside Presets, a half each on one row

#### Scenario: An app's Sound section
- **WHEN** an app's Sound section has Master volume, Sound effects and Ambient sound
- **THEN** Sound effects and Ambient sound share the column beside Master volume, a half each on one row

#### Scenario: Adaptive FPS
- **WHEN** Render shows the FPS section
- **THEN** Render, Tracking and Rate step share the column beside Sync render with tracking, a third each on one row

#### Scenario: Four switches in a row
- **WHEN** a section has four consecutive switches
- **THEN** they fill two columns as two pairs, never three and one alone

#### Scenario: A lone switch
- **WHEN** a switch has a dropdown or another wide field on each side
- **THEN** it keeps a column of its own

#### Scenario: A lone dropdown
- **WHEN** a two-column field grid ends with a dropdown that has no field beside it, such as Debug Tests' App or Desktop Render's Eye width
- **THEN** that dropdown fills one column, as wide as a paired dropdown, and leaves the other column empty

## REMOVED Requirements

### Requirement: A dropdown alone on its row fills it
**Reason**: The panel draws every dropdown one column wide; stretching a lone one across both columns made it read as too long beside the rest.
**Migration**: A lone dropdown keeps one column, now stated by the "A lone dropdown" scenario of "Switches and number steppers share a settings column".
