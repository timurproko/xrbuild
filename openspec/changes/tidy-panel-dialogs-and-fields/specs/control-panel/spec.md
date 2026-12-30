## ADDED Requirements

### Requirement: A dropdown alone on its row fills it

In a two-column field grid, a bare dropdown left alone on the last row SHALL run the grid's full width. A field with a status beside it that runs the full row SHALL NOT count toward the pairs. Dropdowns in pairs, dropdowns with a status or actions beside them, and other controls SHALL keep their cell.

#### Scenario: A lone dropdown
- **WHEN** a two-column field grid ends with a dropdown that has no field beside it, such as Desktop Render's Eye width or Debug Tests' App
- **THEN** that dropdown is as wide as the grid, and the dropdowns paired above it keep half

#### Scenario: A pair
- **WHEN** the grid's last row holds two dropdowns
- **THEN** each keeps half the row

#### Scenario: After a full-row field with a status
- **WHEN** a field with a status beside it runs the full row of the grid, and three dropdowns follow
- **THEN** the first two share a row and the third fills its own

## MODIFIED Requirements

### Requirement: Shared thin tab and search indicators

Text, activity, compact, icon and legacy tabs, not secondary tabs, SHALL use one rounded accent underline on the divider, 1px in whole device pixels. Search underlines SHALL use the same thickness. Selection changes SHALL animate consistently even without DOM IDs, entry and resize SHALL snap to the selected tab, and reduced motion SHALL disable transitions. Icon tab strips SHALL align their first visible icon and trailing action icon with equal optical insets, including after overflow changes.

#### Scenario: Consistent underline geometry
- **WHEN** tabs or search render on any core page
- **THEN** their indicator has the same 1-pixel height, colour, edge shape and divider alignment

#### Scenario: Compact icon edges
- **WHEN** tabs switch to icons or the visible overflow selection changes
- **THEN** leading and trailing icon frames remain equally inset using shared component geometry

#### Scenario: Same thickness at a fractional display scale

- **WHEN** the panel shows several tab bars at a fractional display scale such as 150% or 187.5%, each bar at its own sub-pixel position
- **THEN** every selected-tab underline covers the same whole number of device pixel rows, 1px rounded to the nearest device pixel: two at 150% and 187.5%, one at 100% and 125%

#### Scenario: One search bar wherever it opens
- **WHEN** the person opens the search in Debug Tests' Cases, the Apps sidebar or the Design section, inside a React-drawn area or not
- **THEN** the open search draws the same thin line across its whole strip
- **AND** the Apps search's name and placeholder read Search projects, shown whole
