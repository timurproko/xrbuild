## ADDED Requirements

### Requirement: The design system draws every repeated pattern with a React component

The panel SHALL draw a toggle pill, a segmented choice, a filter chip, a spinner and its busy mark, an alert, a disclosure, a rate stat, a code block with its copy action, and a log and its entries with the design system's React components, and the Slider SHALL offer a hue variant. The design system SHALL also offer a Media component for the stage a camera feed is drawn into; the Design library draws it, and no panel view does. A view SHALL NOT keep its own markup copy of one of the first group. A component SHALL draw the ids, classes and data attributes of the markup it replaces, so the panel looks and behaves as before.

#### Scenario: Dev server toggle
- **WHEN** the Apps workflow card shows a Dev server toggle
- **THEN** it is the `Toggle` component's compact pill, with its checkbox id, `data-run-param` and busy state unchanged

#### Scenario: Header frame-rate badges
- **WHEN** the header shows the page and hands frame rates
- **THEN** each is a `Stat` with its `data-stat`, tone class, icon, value, unit and tooltip unchanged

#### Scenario: Loading spinners in dialogs
- **WHEN** the Hands adjust, Debug overlay or Icon studio dialog is loading
- **THEN** it shows the `Spinner` with the same class, size and place as before, announced as Loading where it was

#### Scenario: Library page for each component
- **WHEN** the person opens the Toggle, Segmented, Filter chip, Spinner, Alert, Disclosure, Stat, Code block, Log, Media or Slider page
- **THEN** every variant tile is drawn by the component, and the Slider page includes a Hue tile
