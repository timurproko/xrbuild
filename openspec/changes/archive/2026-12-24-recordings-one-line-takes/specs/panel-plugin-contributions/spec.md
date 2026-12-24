## MODIFIED Requirements

### Requirement: Owned console contribution

A compatible extension SHALL be able to add an owner-qualified console tab in the status bar that doubles as its opener, with toolbar actions, header controls between its title and those actions, a fixed strip under the toolbar and a scrolling body in the drawer. The host SHALL retain the existing drawer's resize bounds, default height, open/close state, focus, selection and persisted ordering. Duplicate contribution identities SHALL be refused.

#### Scenario: Extension tab opened from status bar
- **WHEN** the person activates an extension's status-bar item
- **THEN** the existing console opens on that tab and a second activation closes it under the ordinary console behavior
- **AND** the drawer header shows the contributed title, not a second tab

#### Scenario: Fixed controls and scrolling rows
- **WHEN** the contributed body's content is longer than the drawer
- **THEN** only the body scrolls while its toolbar and fixed strip remain available

#### Scenario: Existing console without plugins
- **WHEN** no compatible extension is selected
- **THEN** Jobs, Logs and Debug retain their existing content, controls, focus and persisted ordering without placeholders

#### Scenario: Restoring a contributed tab
- **WHEN** a previously reordered contribution becomes available after the built-in tabs have appeared
- **THEN** its single status-bar tab returns to its saved place without duplicating any item

#### Scenario: Header controls
- **WHEN** an extension's tab puts controls in its header mount
- **THEN** they sit between the tab's title and its toolbar actions and span the width between them
