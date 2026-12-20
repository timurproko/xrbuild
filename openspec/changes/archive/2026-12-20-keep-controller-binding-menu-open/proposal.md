## Why

The first binding edit selects the app's Custom schema. When the saved project catalogue redraws Application > Controllers, the dropdown for the next input can close before the person makes a selection.

## What changes

- Keep an open binding menu attached to the same input through that redraw.
- Keep the existing schema, save order and lock rules; do not retain the menu across a different app or settings scope.

## Capabilities

### Modified capabilities

- `controller-mappings`: A second binding choice remains available through the first Custom selection redraw.

## Impact

Only the control panel's controller binding fields, their browser journey and their user documentation change. There is no storage, API or runtime format change.
