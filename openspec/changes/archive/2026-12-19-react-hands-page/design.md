# Design

## Context

`hands.js` and its sibling scripts adopt nodes by id and data attribute, keep a write queue with revisions, and read form values directly from the DOM. Rewriting that state into React state would change timing the live session and the save protocol depend on.

## Goals / Non-Goals

React draws all markup that was a string, and owns the parts whose shape changes with state. The controllers, the write queue, the three.js view and the session wire stay as they are. Nothing a person sees or does changes.

## Decisions

- A page component is drawn once into `#hands-app` with a synchronous `drawInto` (createRoot and flushSync), so the nodes exist before `hands.js` runs and adopts them. `#hands-app` is `display: contents`, so the header and workspace lay out as the body's own children.
- The skeleton is not a `data-react-root`. Its selects, number fields and ranges are still enhanced by the design system and read natively by controllers and tests. Static trees are never re-rendered, so enhancer and controller changes to them (hidden, selected, values) cannot be overwritten.
- Parts that change shape are store-driven: the Display widget and toggles (`displayStore`, published synchronously so readers see the checkboxes at once), the overflow menu of tabs (`overflowStore`) and the plugin setting fields, which redraw when the plugin's schema changes.
- A shared menu keyboard helper moved to its own module so tab components can use it without importing the navigation script, whose import starts the loading indicator before the page is drawn.
- Node cannot load `.tsx`, so scripts that Node tests import draw their markup through callers. The prerequisite setup view keeps its own string markup, because it is bundled for the packaged setup and its audited bytes are pinned.

## Risks / Trade-offs

- Two owners of a node (React draws it, a controller edits it) → the nodes React draws once are never re-rendered; only store-driven parts re-render and controllers do not edit those.
- The prerequisite setup view bundles `hands.css`, whose audited hash and marker count change by two selectors → the audited constants are updated with the reason.

## Migration Plan

No saved data or settings change. The remembered tab key is read before first paint as before. Reverting restores the string templates.
