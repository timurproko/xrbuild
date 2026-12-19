# Proposal

## Why

The Hands page is built from `hands.html` plus HTML strings in its view scripts (adjustments, post-processing, layers, recorder, setup dialog), and the design-system enhancers rewrite what those strings produce. The Settings and App cards already moved to React components; the Hands page is the next large page that still has two owners for each piece of markup.

## What Changes

- The Hands page skeleton (header, run control, viewport tools, Display widget, side panel, Setup form, tab strip) is drawn by React components from a small boot module. `hands.html` keeps the head, the import map and one empty mount element.
- The Display widget and the Display tab's switches, the tab strip's "More tabs" menu and the declared post-processing setting fields are drawn from state the page publishes to a store. The Transform and Display forms, the colour menu, the Layers frame, the Smoothing and mesh forms and the recorder buttons are drawn by components; the controllers that read and write their values keep working on the same ids and data attributes.
- The string templates these components replace are deleted.
- The three.js hand view stays an imperative island, and the live session wire is unchanged.
- People notice no change: DOM ids, classes and data attributes stay.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: how the Hands page is drawn.

## Impact

The control panel's Hands page and its tests. The Hands skeleton is not marked as a React root, because its native selects, number fields and ranges still rely on the design-system enhancers and on tests and scripts that read them as plain form controls.
