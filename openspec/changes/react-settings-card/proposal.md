# Proposal

## Why

The control panel builds its pages from HTML strings in one very large script, and its design-system enhancers rewrite the DOM those strings produce. Each new row, section or page is another string builder plus another place that has to re-run the enhancers, so the interface grows harder to change. React components give each part one owner and one place to read its data.

## What Changes

- The panel server serves TypeScript and JSX files under its UI folder, transformed on request without a build step, and serves React 19 as ES modules from a vendor route; the page declares them in an import map.
- Every design-system enhancer skips a subtree marked as a React root, and the panel's own React building blocks draw the design system's finished markup and classes.
- One store module exposes the page's state to React; the page script notifies it where it already re-renders.
- The app's lower Settings card moves to React behind a section registry (key, title, visibility, component). Tabs, the saved drag order, attention dots and collapse follow the registry. The controller map and the Run presets menu stay imperative islands.
- The design gallery shows the building blocks and the Settings sections.
- People notice no change: DOM ids, classes and data attributes stay.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: how the panel serves its browser code and draws the Settings card.

## Impact

The control panel's server, its design-system script, its page script and a new React folder under its UI. Adds React and React DOM as dependencies of the control panel. Other pages move to React in later changes.
