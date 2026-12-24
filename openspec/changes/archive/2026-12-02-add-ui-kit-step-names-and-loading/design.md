# Design

## Status bar and console drawer

- `ui/features/console/status-bar.js` mounts one shared bar per page (reference-counted). Restart, Rebuild and Update are items that show
  only while needed; a blocked item is disabled with its reason. Restart hides while Rebuild is needed, and a successful
  Rebuild restarts the panel itself when a restart is needed.
- `ui/features/console/console.js` is a fixed drawer above the bar with Jobs, Logs and Debug tabs. It floats over the page; an open
  drawer adds bottom padding equal to its height so content under it can be scrolled into view, and a page that fits
  gains no scroll. Hands lines come from `src/activity-log.ts`, kept by the panel.
- Filter chips select rather than hide: none selected shows everything. Chips read by meaning: job life (Queued,
  Running, Done) then Cancelled and Failed; log sources App (with its dev server), Hands, Jobs, Panel, then Messages,
  Warnings, Errors.

## One edge rule

- Every page body reserves the status bar; the workspace's bottom padding is the only space under the last card, so
  cards drop their trailing margin.
- `ui/design-system/enhancers/scrollbars.js` places every overlay bar: the page bar runs from below the sticky header plus the top padding to
  the bottom padding above the status bar or drawer. A sidebar or side panel bar stays 16px inside its content area,
  measured from its tab header (or the card's top) to the card's bottom. Bars never draw over the header or drawer.
- Scrollers fade 16px at an edge through a mask whose size comes from scroll-driven animations of two registered
  properties, so a fade exists only while content is hidden past that edge. Pinned sidebar headings fade their last
  8px. The page fades under the header and above the status bar within its own padding.

## Fields

- Checkboxes, switches and colour pickers share the dropdown's fill and hover border token (`--field-hover-line`).

## Plugin settings kept out of Settings

- A config field may carry `hidden: true` (config only). Settings never renders or sends it, so its stored value is
  kept. The Headset toolchain fields use it because Headset setup writes them.

## Rebuild and locks

- Rebuild always reinstalls and clears the dev server's dependency cache so replaced `file:` dependencies are copied
  again. `src/owned-lock.ts` recovers a lock whose owner process is gone and explains any other lock in one line.
