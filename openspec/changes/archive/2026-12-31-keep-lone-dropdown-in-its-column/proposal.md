# Proposal

## Why

A dropdown left alone on the last row of a two-column field grid, such as App in Debug Tests or Eye width in Desktop
Render, was stretched across the whole grid. It reads as too long next to the rest of the panel, where every dropdown
takes one column, half the grid.

## What Changes

- Remove the shared rule that widened a bare dropdown alone on the last row of a two-column field grid to the grid's
  full width. That dropdown takes one column again, as wide as a paired dropdown.
- A dropdown still fills its own column, and where a grid has one column it is still as wide as the grid.
- The Design section's Select page shows the lone dropdown in its column.

## Capabilities

### Modified Capabilities

- `control-panel`: a lone dropdown keeps one column of its field grid; the requirement that it fills the row goes.

## Impact

The design system's stylesheet, the Design section's Select page, and the browser tests that measured the lone
dropdown's width.
