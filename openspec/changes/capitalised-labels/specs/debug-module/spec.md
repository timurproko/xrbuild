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
