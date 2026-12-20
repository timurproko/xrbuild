# Proposal

## Why

On a window wider than the panel's maximum content width, opening the console drawer moved the page scrollbar from the window's right edge to the edge of the centred content, about 400 pixels in on a 2560-pixel screen. The Apps sidebar also started 20 pixels below the content beside it whenever the drawer was open. At fractional display scales, such as 187.5%, a thin row of page content showed through along the status bar's top line, at the bar's corners and wherever bright content passed under it.

## What Changes

- With the drawer open, the workspace scrolls across the whole window: its content keeps the capped width, centred by wider side padding, and the page scrollbar sits at the window's right edge as it does on narrower windows and with the drawer closed.
- The sidebar resize handle follows the centred content, so it still sits between the sidebar and the content.
- With the drawer open, a sticky workspace sidebar rests level with the top of the content column.
- The fade above the status bar reaches over the bar's top line and draws that line itself, so no part-row of page content shows between them at any display scale.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: page edges on wide windows, the sidebar's top with the drawer open and the status bar's top line.

## Impact

The control panel's console layout and design-system styles and their browser tests. No saved data, settings or markup change.
