## Context

`status-bar.js` owns the bar and More's menu; `console.js` owns the drawer and the list of console tabs, built-in and
contributed, and publishes them to the bar's React view (`react/console/status-bar.tsx`). The tab strip keeps a drag order
shared by every page (`tab-reorder.js`, strip `console`), which already keeps a place for tabs not drawn now.

## Goals / Non-Goals

**Goals:** the console tabs beside More and the maintenance labels at the right end; a checkbox per console tab in More
that shows or hides it, kept across reloads, all shown by default; the drawer behaving as before.

**Non-goals:** hiding More or the maintenance items; a setting stored by the panel server; new drawer behaviour beyond
closing when its own tab is hidden.

## Decisions

- **The console owns the choice.** `console.js` keeps the hidden tab ids in browser storage (`panel.statusHiddenTabs`) and
  publishes each tab with `shown`. Saving the hidden ids rather than the shown ones lets a tab contributed later start
  shown without a migration.
- **One view draws both places.** The bar draws only shown tabs; More's menu draws every tab as a `menuitemcheckbox`
  with a box styled like the shared checkbox. Both list the tabs in the strip's saved order, read through
  `sharedTabOrder`, so the menu matches the bar.
- **A hidden tab keeps its place.** The strip already merges its saved order with the tabs drawn now
  (`data-xrb-keep-hidden-order`), so a tab ticked again returns where it was.
- **One Tab stop stays.** While the console's current tab is hidden, the first shown tab takes the strip's Tab stop.
- **Hiding the open tab closes the drawer.** Its bar item was the way to close it from the bar, and the drawer's tab
  list would point at a tab that is not drawn.
- **Maintenance labels sit flush at the right end.** A spacer after the tabs pushes them there; the handoff bar uses the
  same spacer so Reloading does not jump when the real bar replaces it.

## Risks / Trade-offs

- Reloading in the Update chip's place now keeps the chip's right edge rather than its left: its spinner sits on the
  dot's centre line but further left by the difference in label width. Keeping both edges would need a reserved gap at
  the bar's right end.
- A person who hides every tab sees only More and the maintenance labels; More still lists every tab to bring them back.
