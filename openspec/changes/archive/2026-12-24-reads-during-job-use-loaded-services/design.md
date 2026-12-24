## Context

`Panel.readPluginServices` is the gate for page reads that depend on plugin services. A read starts a discovery check when the last one is older than a second, then waits for it. The project list and the plugin inventory (`allowStale`) waited at most 150 ms, and not at all during a job. Every other gated read waited until the check settled: panel extension routes (`/api/panel-extensions`, `/api/panel-extensions/<owner>/<action>`, `/panel-extensions/<owner>/<file>`), managed tool pages and API reads such as Run settings. Extension routes then also reconciled the extension catalog from disk on every request.

`checkPluginServices` never replaces the loaded services while a job is active: after the check it marks the services as changed and returns, and the next check after the job refreshes them and sends `plugins-changed` and `projects-changed`. A check during a job can only mark services as changed or invalidate them when plugin code changed.

A browser opens at most six connections to one origin. A page with a hand recorder mounted polls its state from several places every 750 ms and reads the extension list every 3 s; with the event stream that is six requests, all held while a check runs. The page's ping then waits behind them, and the session check after a failed read reports Session closed once two 5 s pings fail.

## Goals / Non-Goals

**Goals:** While a job runs, no page read waits for a discovery check or an extension catalog reconcile; such reads answer from what is loaded. Reads with no job running and all mutations behave as before.

**Non-goals:** How often discovery runs, which is separate work. Reads during an app run without a job: a hand session or capture already stops checks from starting, so a recording page does not wait then. Changing the browser side, which already treats a flagged response as provisional.

## Decisions

- **One rule in the gate.** `Panel.readsUseLoadedServices()` is true while a job is active. `readPluginServices` returns at once, flagged as answered during a check, when it is true and a check is running. This covers extension routes, managed tool pages and gated API reads in one place, and keeps the existing no-wait behavior of the project list and plugin inventory during a job.
- **A job, not every deferral.** The check also defers its refresh while an app runs or settings are written, but the reported stall was during a build, and a running app with hand input already stops checks from starting. The rule follows the job condition the project list already used.
- **Extension reads skip the reconcile during a job.** `PanelExtensions.handle` takes `reconcile`; the server passes false for GET and HEAD while `readsUseLoadedServices()` is true. Reconciling re-reads the catalog and each owner's module, the same disk work as discovery's catalog stage, and plugin changes are refused while a job runs, so the loaded extensions are the ones the job started with.
- **Mutations unchanged.** POST, PUT and DELETE still call `synchronizePluginServices(true)` and refuse at the 10 s deadline. A Run, Build or Publish still checks the Run settings receipt it sends, so a receipt read during a job cannot admit an action on services that changed.

## Risks / Trade-offs

- A read answered during a check can show services that the check then marks as changed. Actions are refused while services are marked as changed, and the panel refreshes them after the job and tells open pages.
- An extension whose files change during a job keeps answering from its loaded instance until the job ends; the first read after the job reports that a restart is needed, as before.
- An extension that failed to load before a job starts stays unavailable until the job ends.
