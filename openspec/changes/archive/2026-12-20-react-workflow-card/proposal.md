# Proposal

## Why

The app's workflow card (the Run, Publish and Build tabs) is the largest view the control panel still draws from HTML strings: one long render function assembles the tabs, the fields, the action row and the lists, a second pass wires listeners onto the new nodes, and guards keep that redraw from taking a typed value or the focus away. As the card grows each new field adds a string builder, a listener and another guard. React components give each part one owner and keep the page's focus and typed values in place without those guards.

## What Changes

- The workflow card is drawn by React components from one plain model that the page builds from its state: the tabs and the tools button, notices, the platform field and Run options, the package fields and version, the Embedded switch, the publication fields, the surface's primary action, the Builds list and the Live list, and the locked-by-run and locked-by-rebuild states.
- A redraw from the panel's state makes the card's form controls again; any other redraw updates the card where it stands, so the focused control, the tools button and a value being typed keep their place.
- The card's height transition and the reveal of its lists become effects that run when the card draws.
- The string builders for the card, the guard that deferred redraws while a value was typed and the code that restored focus by hand are removed.
- The design gallery shows the card's states.
- People notice no change: Run, Publish and Build start with exactly what the page shows, and DOM ids, classes and data attributes stay.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: how the panel draws the app's workflow card.

## Impact

The control panel's page script, a new workflow card component and model types under its React folder, its design gallery and its tests. Other pages move to React in later changes.
