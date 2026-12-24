# Design

## One root, a model and islands

`HandsPage` mounts once through `createRootMount`. Controllers write the page's model with `updateHandsPage(patch)`, which merges and flushes, and read it with `currentHandsPage()`. The three.js canvas, the header run control and frame-rate dock, the view's run and frame-rate slots, and the fullscreen button stay plain DOM that a controller owns; each is marked `data-react-island`, which lets the design-system enhancers work inside it, and React renders it once. `hands-presets.js` adds the presets slot to the tab strip itself.

## Editors that stay state machines

The adjustment, post-processing and layer editors keep their own state machines (drafts, autosave, conflicts). They draw from the primitives under persistent roots and the controllers still adopt their controls by data attribute. Moving them onto the store is a known gap, left to the later part that separates logic from views; the layer picker and its empty states are already published through `publishLayerPicker`.

## Dropdowns

The `Select` primitive carries its value in a hidden input and draws its button after mount. The page's controllers read that input, so a test reads the choices from the owner's `data-options` and sets a value by writing the input and dispatching `change`. A one-shot picker (Add layer) resets its input after it reports the pick.

## Layout

`hands-layout.js` still measures the header and sets `hidden` and `data-icon-tabs` itself, because the widths it reads exist only after layout.
