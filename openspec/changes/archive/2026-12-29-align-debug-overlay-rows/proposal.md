## Why

The running Debug overlay docks the whole sheet, but every row starts at its first column. With Bottom · Center selected and four cards above a lone Machine card, Machine stays at the left edge instead of sitting under the center.

## What Changes

- Apply the horizontal Position choice to every row, including a row with one card.
- Keep card order, one- and two-block widths, vertical placement, and toolbar behavior unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Each rendered overlay row honors the horizontal Position choice.

## Impact

The running overlay renderer, its browser coverage, and the Debug user guide. No change to saved settings, the preset editor, or package format.
