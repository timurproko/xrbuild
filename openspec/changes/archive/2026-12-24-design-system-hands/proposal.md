# Proposal

## Why

The Hands page drew its markup once with `drawInto`, the design-system enhancers finished it, and the controllers adopted the nodes by id and by querying the document. The same dropdown, number-with-slider row, swatch, switch, chevron and Retry/Use saved block was hand-written 47 times across the page, and the tab strip read the document itself. A change to one of them had to be made in each copy.

## What Changes

- The Hands page is one React root. Its dropdowns, number rows with sliders, swatches, switches, chevrons, icon buttons, tab strips and Retry/Use saved blocks come from the design-system primitives and composites.
- The page has a store (`react/hands/page-state.ts`). `hands.js` and the controllers publish models into it and receive changes through its `on` callbacks; `hands/tabs.tsx` no longer queries the document.
- New shared parts: `Swatch`, `Recovery`, `Select` options for a summary, a one-shot pick and a change callback, and a number with slider that takes a trailing control.
- A dropdown on the page is a hidden input beside a button; a controller reads `.value` and `change`, and the choices are the owner's `data-options`.
- A boolean on the page draws as an On/Off switch, and the drifted looks of the number rows and swatches follow the shared scales.
- The adjustment, post-processing and layer editors draw from the same primitives and stay shared with the Apps Hands dialog.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: the Hands page is one React root drawn from the design system; its controls are read through hidden inputs and a model.
- `control-panel`: the page's shared parts.
