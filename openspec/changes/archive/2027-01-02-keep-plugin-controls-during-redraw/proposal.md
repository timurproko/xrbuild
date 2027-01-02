## Why

A background inventory or choice read can redraw Settings or Plugins between opening a control and selecting an item. Rebuilding the control drops that interaction. The requested fix authorizes one shared redraw rule, without changing how either page looks.

## What changes

- Keep the current controls while the person uses them, and catch up to the latest saved values after the interaction.
- Keep the normal controls drawn while reads are pending.

## Capabilities

### Modified Capabilities

- `control-panel`: Protect interactions with plugin controls during background redraws on both pages.

## Impact

Control panel UI and its browser coverage; no API or settings format changes.
