## ADDED Requirements

### Requirement: The design system draws every repeated pattern with a React component

The panel SHALL draw its toggle pills, segmented choices, filter chips, spinners, alerts, disclosures, rate stats, code blocks and logs with the design system's React components, and a view SHALL NOT keep its own markup copy. A component SHALL keep the ids, classes and data attributes of the markup it replaces.

#### Scenario: Dev server toggle
- **WHEN** the Apps workflow card shows a Dev server toggle
- **THEN** it is the `Toggle` component's compact pill, with its checkbox id, `data-run-param` and busy state unchanged

#### Scenario: Header frame-rate badges
- **WHEN** the header shows the page and hands frame rates
- **THEN** each is a `Stat` with its `data-stat`, tone class, icon, value, unit and tooltip unchanged

#### Scenario: Loading spinners in dialogs
- **WHEN** the Hands adjust, Debug overlay or Icon studio dialog is loading
- **THEN** it shows the `Spinner` with the same class, size and place as before, announced as Loading where it was

#### Scenario: Slider hue and Media stage
- **WHEN** the Design library is opened
- **THEN** Slider offers a hue variant and a Media component draws the stage a camera feed uses, though no panel view draws it

#### Scenario: Library page for each component
- **WHEN** the person opens the Toggle, Segmented, Filter chip, Spinner, Alert, Disclosure, Stat, Code block, Log, Media or Slider page
- **THEN** every variant tile is drawn by the component, and the Slider page includes a Hue tile
