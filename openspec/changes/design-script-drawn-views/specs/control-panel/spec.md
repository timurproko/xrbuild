## ADDED Requirements

### Requirement: Notices, menus and setup views are drawn by design-system components

The panel SHALL draw its toasts, context menus, preset menu, page Loading card, Desktop setup checklist, error dialog and controller map with the design system's React components, and the Design library SHALL draw those same components with every state. The scripts that own their timing and state SHALL keep their calls, ids, classes and data attributes.

#### Scenario: A toast is raised
- **WHEN** a script calls `toast()` with a tone, a message and an action
- **THEN** the notice is the `Toast` component with its id, tone, role, action and Dismiss button unchanged, and closing it removes it as before

#### Scenario: A preset menu is opened
- **WHEN** a person opens the Run presets, Hands, Debug or Controllers preset menu
- **THEN** its rows, actions and Save dialog are the preset components, and choosing, renaming, deleting and saving behave as before

#### Scenario: Desktop setup lists its prerequisites
- **WHEN** the Desktop setup checklist opens
- **THEN** the `Dependencies` component draws the steps and one build-tools group with a single Install or Repair button

#### Scenario: Library page for each component
- **WHEN** the person opens the Toast, Context menu, Preset menu, Loading, Dependencies or Controller map page, or the Error tile of the Dialog page
- **THEN** the page draws the component the panel uses, not a copy of its markup
