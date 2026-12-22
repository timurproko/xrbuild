## ADDED Requirements

### Requirement: Settings page keeps focus through a redraw

A redraw of the Settings page, such as one a new plugin inventory causes, SHALL put keyboard focus back on the control in the page's content that had it, including the Theme button, with a text field's caret or selection. Focus SHALL NOT move to a control in another Settings module's section.

#### Scenario: Theme chosen before a new plugin inventory
- **GIVEN** a person chose a Theme on the Settings page and keyboard focus is on the Theme button
- **WHEN** a new plugin inventory draws the Settings page again
- **THEN** keyboard focus is on the new Theme button
