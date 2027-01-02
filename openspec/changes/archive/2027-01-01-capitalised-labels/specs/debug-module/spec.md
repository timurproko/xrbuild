# Debug-module spec delta

## MODIFIED Requirements


### Requirement: Debug page uses a shared tabbed sidebar

Debug SHALL place Widgets and Overlay in a shared right sidebar with selection indicators, matching panels and keyboard navigation, plus the same Presets icon menu as Hands. The sidebar SHALL fit active content within desktop height, scroll internally when needed and stack below the board on narrow screens. Capitalised lifecycle badges SHALL follow restart, rebuild and update slots; the board SHALL not repeat the page title or status.

#### Scenario: Sidebar tabs
- **WHEN** a person selects a sidebar tab with a pointer or arrow, Home or End key
- **THEN** only its panel is visible, focus and selection agree, and edits still save to the selected preset

#### Scenario: Header lifecycle labels
- **WHEN** Apps, Hands or Debug changes lifecycle state or maintenance labels appear
- **THEN** the capitalised status remains after restart, rebuild and update, and the Debug board shows no repeated title or running-status text

#### Scenario: Remove controls
- **WHEN** a widget appears on the editable board
- **THEN** it has the same accessible icon dimensions, target and hover geometry as other shared icon buttons, aligned near the corner without a tooltip, and removing it updates the preset

#### Scenario: Desktop and narrow layout
- **WHEN** the viewport is wider than 1000px or narrowed to 1000px or less
- **THEN** the sidebar is beside the board on desktop and below it on narrow screens without horizontal overflow
