## Context

A restart whose served browser files changed, an Update activation and a development page change all call `replacePanelDocument`: it saves the view, opts into a cross-document view transition and replaces the document. The new page holds the old frame (a paused view-transition group) until its startup reads settle. Measured on the Apps page in headless Chrome, that hold showed one still picture for about 5 seconds after the server was back; with a slower startup read it grew past 12 seconds.

## Goals / Non-Goals

**Goals:** the current page stays live while the updated page loads; the switch shows the finished page with the saved view and no held frame or loading state; every browser that cannot do this keeps today's held reload.

**Non-goals:** replacing modules in place (hot module replacement); background loading for Hands, Debug and Calibration; changing the server, the restart protocol or when a reload is needed.

## Decisions

- **Prerender, not a component swap.** The panel is mostly plain ES modules with page-wide listeners and state, and a module cannot be evaluated twice in one document. An Update restart changes many of them, so a component swap would fall back to a full reload in exactly the case that freezes today. Chrome's speculation rules can prerender the page's own address; a `location.replace` of that address then activates the prerendered document at once.
- **Opt-in per page.** `data-background-swap` on the root marks a page that may load a hidden copy of itself; its value names the body attribute that marks its startup reads finished (`data-panel-loaded` on Apps, Plugins and Settings).
- **The hidden page reports through localStorage.** Until activation a prerendered page's sessionStorage is a copy taken when the load began and its BroadcastChannel messages do not arrive, but its localStorage writes raise `storage` events in the page in view. `theme.js`, the first script of every page, reads a per-attempt id from the copied sessionStorage and writes `started`, `drawn` (shell revealed and loaded), `ready` (startup reads finished, loaded images decoded) or `gone` (dropped before activation) under `panel.backgroundSwap`.
- **The page in view owns the timing.** `background-swap.js` waits 3 s for `started`, then up to 60 s for `drawn` and 10 s more for `ready`; when either wait runs out it shows the hidden page as it is, keeping its progress rather than loading afresh. It switches only when no pointer is down, no press or key happened in the last 700 ms and no write is in flight; a development reload also waits for dialogs, menus and starting jobs as before. A write from the page in view, a development change or a changed address loads the hidden page again; a dropped page is loaded again twice.
- **The switch holds nothing.** `replacePanelDocument(doc, { held: false })` saves the view and writes the restart handoff for the rare fresh load, but neither shows Reloading nor opts into the view transition. The activated page drops that handoff, takes the saved view from the now live sessionStorage and applies it (once revealed, if it was shown before drawing); a carried Update notice waits for activation so its toast is seen and logged once.
- **Fallback is today's path.** No speculation-rules support, a hidden tab, no `started` in time or a page dropped three times removes the rule (Chrome then discards the prerender at once) and runs the held reload unchanged.

## Risks / Trade-offs

- During a restart, sending controls stay paused for the few extra seconds the hidden load takes, as they are while the panel is away; reading, scrolling and switching views work.
- Two copies of the page run for those seconds, each with its event stream and startup reads.
- Browser tests that attach DevTools to the page target disable prerendering, so they keep exercising the held path and wait 3 s longer per reload. A test reaching the background path attaches through the tab target.
