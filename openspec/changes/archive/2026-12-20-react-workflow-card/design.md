# Design

## Context

The previous change moved the lower Settings card to React behind a store, building blocks and a registry. The workflow card above it was still one render function that returned HTML strings, replaced the card's children on each redraw and then attached listeners to the new nodes. A guard postponed any redraw while a field held an unsaved edit, and a second piece of code restored focus after redraws that were not postponed.

## Goals / Non-Goals

Draw the whole workflow card with React components on the existing foundation, keep every DOM id, class and data attribute, and remove the guards the string rendering needed. Run, Publish and Build keep starting with exactly what the page shows. The pure model modules for Run settings and platform adapters stay unchanged. Moving other pages is not part of this change.

## Decisions

- The page builds one `WorkflowModel` from its state (`buildWorkflowModel`) and publishes it to a store, as it does for the Settings card. The model holds data and a few callbacks, never markup; the model builders keep the rules the string builders had (which action shows, what disables it, what the tooltip says).
- The card's host is the first child of `#detail`, before the Settings host. The page draws Settings first and the workflow card second, so the card's height transition measures the final layout.
- A redraw from the state increments an epoch that keys the forms, which makes uncontrolled inputs again as the strings made them. Any other redraw keeps the nodes, so React updates `defaultValue` and the browser keeps what was typed. The tab strip, the tools button and the action row sit outside the epoch key, so they keep focus without a restore step.
- The height transition is a layout effect of the card: the page measures the card's height before a redraw that asks to animate, and the effect eases from it to the new height after React has drawn. The Builds and Live lists collapse inside React, and the collapsed state keeps its storage keys.
- Form listeners attach once per form element through ref callbacks. The handlers read the selected app from one context object the page fills on each redraw, so they never act on a stale app.
- The Builds list reads its own store, so a package arriving or leaving redraws that list alone, and the card keeps the leave and arrive animations through the same maps as before.
- Build disables at once on press through a flag in the model, replacing a direct write to the button.
- The `data-publication-effect` reveal loop was dead code: no markup carried that attribute. It is removed without replacement.

## Risks / Trade-offs

- An in-place redraw could leave a stale unsaved value where the strings used to drop it → a redraw from the state still remounts the forms, so only background refreshes keep an edit, which is the behaviour the removed guard approximated by postponing them.
- The page still disables fields while an app runs by writing to the nodes → it does this after each draw and records what it locked, as before; moving that into the model is left for the change that moves the run state.
- A tab drag moves nodes React owns → the card redraws on the strip's reorder event and on the saved platform order, so React's order follows the DOM's.

## Migration Plan

No saved data or settings change. The saved tab order and the collapsed state of the lists keep their keys. Reverting the change restores the string builders with the same DOM.

## Notes from verification

- The tab strip carries `data-panel-height-managed`: the shared tab enhancer no longer eases the card on a tab press, because the app already eases it once from its own redraw. Without it the card eased twice and the Build button moved under a press.
- A refused number keeps its draft on screen: redraws wait until one is forced (the old `state.dirty` did this implicitly).
