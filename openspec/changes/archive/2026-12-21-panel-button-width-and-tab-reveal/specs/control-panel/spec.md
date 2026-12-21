## ADDED Requirements

### Requirement: Standard panel action buttons share a minimum width

Standard labeled buttons in the control panel SHALL use the same minimum width as Cancel in Updating. Their width MAY grow for longer labels. Icon-only controls, explicitly compact controls, navigation, and specialized controls with their own sizing SHALL retain their component geometry. Standard action rows SHALL keep their buttons usable without clipping at narrow sizes.

#### Scenario: An Update fails

- **WHEN** Update needs attention offers Close and Retry
- **THEN** both buttons use the same minimum width as Cancel in Updating, without changing their text or actions

#### Scenario: Standard and compact buttons share a surface

- **WHEN** a panel surface presents standard actions alongside icon-only, compact or specialized controls
- **THEN** the standard actions use the shared minimum and the other controls keep their established sizes

#### Scenario: A narrow recovery footer contains multiple actions

- **WHEN** the Update recovery footer offers Close, Retry and Restart and the buttons cannot fit in one row
- **THEN** the actions remain visible and usable without horizontal clipping

## MODIFIED Requirements

### Requirement: Application folds to its own tabs

The Application card SHALL fold with its own chevron: collapsed, its sections are reorderable tabs in its header and one shows at a time; expanded, they stack under their headings. Application SHALL start expanded and SHALL remember its own tab, collapse and tab order apart from Runtime's. Both cards SHALL use the same brief tab reveal on collapse and show their tabs immediately with reduced motion.

#### Scenario: Fold Application
- **WHEN** the person collapses Application, selects its Sound tab and reloads
- **THEN** Application shows its sections as tabs with Sound selected, and Runtime keeps its own collapse, tab and order

#### Scenario: Reorder Application tabs
- **WHEN** the person drags an Application tab to a new place
- **THEN** Application keeps that order after a reload and Runtime's tab order is unchanged

#### Scenario: Collapse Application with multiple sections
- **WHEN** the person collapses the expanded Application card
- **THEN** the leading label stays still and the remaining tabs reveal from left to right, as in Runtime

#### Scenario: Collapse either settings card with reduced motion
- **WHEN** the person collapses Runtime or Application with reduced motion enabled
- **THEN** its full tab row appears immediately
