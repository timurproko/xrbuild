# control-panel spec delta

## ADDED Requirements

### Requirement: Settings keep focus through a redraw

A redraw of the app's Settings and App cards SHALL put keyboard focus back on the control that had it when the cards show the same app and platform, with a text field's caret or selection. A number field SHALL get its value selected. Focus SHALL NOT move to a control of another app or platform.

#### Scenario: Field focused while the panel loads
- **GIVEN** a person clicked into an App text field while the panel's startup reads are still running
- **WHEN** the startup plugin read redraws the cards
- **THEN** the field keeps focus and its caret, and the keys typed next land in it

#### Scenario: Number field focused before a redraw
- **GIVEN** a person focused an App number field and selected its value
- **WHEN** the cards are redrawn before they type
- **THEN** the field keeps focus with its value selected, and a typed digit replaces the value

#### Scenario: Redraw for another app or platform
- **WHEN** the cards are redrawn for another app or another platform while one of their fields has focus
- **THEN** focus does not move to the field of the same name in the new cards
