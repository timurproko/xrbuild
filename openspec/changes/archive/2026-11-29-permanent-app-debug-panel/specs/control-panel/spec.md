## ADDED Requirements

### Requirement: Content-fit workspace sidebars

Apps, Plugins, Settings, Design, Hands and Debug sidebars SHALL fit their visible content rather than fill unused viewport height. Long content SHALL remain bounded by available height with scrolling. Existing sidebar widths, resize preferences, sticky positioning where applicable and narrow-screen layouts SHALL remain intact.

#### Scenario: Short content or a smaller active tab
- **WHEN** a sidebar has a short list or the person changes to a shorter tab
- **THEN** its card shrinks to the visible content instead of retaining a stretched empty region

#### Scenario: Long sidebar content
- **WHEN** content exceeds the available viewport height
- **THEN** the sidebar remains bounded and its contents scroll without hiding controls or changing its saved width

### Requirement: Reusable compact dropdown

The shared design system SHALL expose an opt-in compact native-select enhancement with a 28px control, stable longest-option sizing and end-aligned popup positioning. It SHALL preserve normal select semantics, keyboard navigation, disabled states and viewport bounds. The Design gallery SHALL show enabled and disabled examples; Apps Debug profiles and the Design case picker SHALL reuse this component.

#### Scenario: Stable compact selection
- **WHEN** a compact dropdown changes between short and long option labels
- **THEN** its longest-option width remains stable, adjacent controls do not move and its popup aligns to the requested edge within the viewport

#### Scenario: Balanced Debug header
- **WHEN** the app Debug header is visible
- **THEN** its title, enable switch and compact dropdown share a vertical center, with balanced whitespace above the controls and before the widgets

### Requirement: Missing provider validation uses a toast

An app launch rejected because Hands lacks a provider choice SHALL show the shared non-blocking toast with an Open Hands action rather than a generic failure dialog. Repeated attempts SHALL replace the same toast. The launch SHALL remain rejected, and unexpected failures SHALL retain their detailed dialog.

#### Scenario: Recoverable provider choice
- **WHEN** a launch responds with the missing Hands provider validation
- **THEN** an accessible toast explains the missing choice without opening a modal or admitting a run

#### Scenario: Unexpected launch failure
- **WHEN** a different or unexpected startup failure occurs
- **THEN** the existing detailed error presentation remains available

### Requirement: Consistent header and action geometry

Design maintenance badges SHALL follow the title before its right-hand case picker. Hands' preset gear SHALL share the trailing edge inset used by shared header action icons. Circled check/error icons SHALL share frames, ring dimensions and stroke weights with optically balanced inner glyphs. Shared add actions SHALL use solid borders at rest and on hover or keyboard focus.

#### Scenario: Shared header icons and maintenance
- **WHEN** Design or Hands headers are displayed
- **THEN** maintenance stays beside the page title and the gear's trailing inset matches standard header actions

#### Scenario: Solid add actions
- **WHEN** a New project add action is idle, hovered or keyboard-focused
- **THEN** its border remains solid without changing the button's dimensions or disabled semantics
