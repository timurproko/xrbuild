# Design

## Context

`ui/pages/app.js` builds the panel's views from HTML strings and keeps the panel's state. After each redraw the design-system enhancers in `ui/design-system/design-system.js`, driven by a MutationObserver, rewrite the new markup: icons, selects, number steppers, tabs, tooltips and help text. The lower Settings card and the App card after it are one string builder each, with DOM code for the tab strip, its saved order and its attention dots. The panel has no build step, and its pages load plain ES modules.

## Goals / Non-Goals

Give the Settings and App cards React components with one owner each, and make a new Settings section one registry entry. Keep the panel buildless, keep every DOM id, class and data attribute, and change nothing a person sees or does. Moving the other pages and the panel's state to React is not part of this change.

## Decisions

- Transform `.ts` and `.tsx` under `ui/` with esbuild when a page requests them, and keep the result per path until the file's modification time or size changes. Bundle React, its JSX runtime, React DOM and its client entry once into one module per specifier plus a shared chunk under `/vendor/`, and name them in the import map in `index.html`. Unlike a build step, an edit shows on the next load and the repository keeps no generated files; unlike a CDN, the panel works offline with the pinned version.
- Mark a React-drawn subtree with `data-react-root` and make every enhancer skip it, so React owns its DOM. `data-react-island` inside a root hands a subtree back to plain DOM code: the controller map and the Run presets menu stay imperative and are mounted by reference. `data-react-enhance` lets a React tab strip opt into tab reordering; the component redraws on `xrb-tabs-reordered`.
- Building blocks draw the enhancers' finished markup and classes, not a variant, so the stylesheet and the delegated listeners in `app.js` need no second version.
- `app.js` keeps the state. Where it redrew the card it builds a plain model and publishes it to a store that components read with `useSyncExternalStore`. A redraw from the state increments an epoch that keys the form, so uncontrolled inputs are made again as the strings made them; a publish without remount keeps them.
- A section registry entry (key, title, visibility, component, optional heading and classes) gives the section its tab, saved order, remembered tab, attention dot and panel id. Registration order is the default tab order. App is the card after Settings, not a section.

## Risks / Trade-offs

- React and the enhancers could both rewrite the same markup → every enhancer checks for a React root, and a browser test mounts each enhanced control inside and outside one.
- A remount could drop a value a person is typing → only redraws that rebuilt the strings remount, so a field keeps an unsaved value exactly as long as it did before.
- On-request transforms add a cost to the first load of each module → results are kept per path until the file changes, and the vendor bundle is built once per server.
- React and React DOM become dependencies of the control panel → they are bundled from the pinned lockfile versions and served by the panel itself.

## Migration Plan

No saved data or settings change. The saved tab order and remembered tab keep their keys. Reverting the change restores the string builders with the same DOM.
