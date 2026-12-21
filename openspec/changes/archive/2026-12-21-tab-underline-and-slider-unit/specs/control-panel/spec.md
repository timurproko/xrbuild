## MODIFIED Requirements

### Requirement: Shared thin tab and search indicators

All text, activity, compact, icon and legacy tabs SHALL use one design-system rounded accent underline on the divider, 1px in whole device pixels. Search underlines SHALL use the same thickness. Selection changes SHALL animate consistently even without DOM IDs, entry and resize SHALL snap to the selected tab, and reduced motion SHALL disable transitions. Icon tab strips SHALL align their first visible icon and trailing action icon with equal optical insets, including after overflow changes.

#### Scenario: Consistent underline geometry
- **WHEN** tabs or search render on any core page
- **THEN** their indicator has the same 1-pixel height, colour, edge shape and divider alignment

#### Scenario: Compact icon edges
- **WHEN** tabs switch to icons or the visible overflow selection changes
- **THEN** leading and trailing icon frames remain equally inset using shared component geometry

#### Scenario: Same thickness at a fractional display scale

- **WHEN** the panel shows several tab bars at a fractional display scale such as 150% or 187.5%, each bar at its own sub-pixel position
- **THEN** every selected-tab underline covers the same whole number of device pixel rows, 1px rounded to the nearest device pixel: two at 150% and 187.5%, one at 100% and 125%
