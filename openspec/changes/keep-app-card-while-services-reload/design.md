## Context

`loadPluginServices` empties the packager and publisher lists while it reloads them, and every service problem that needs a rebuild or restart empties them too. `/api/projects` and `/api/plugins` answer during that time with the empty lists, and the page drew those answers as final: the platform choices, publish tab, package facts and builds came from them. The page also overwrote its saved plugin services with the empty answer.

## Decisions

- The panel flags the interim answers instead of holding them: `/api/projects` carries `pluginServicesAbsent` per app and `/api/plugins` carries `servicesAbsent`, true while a reload is in progress or a problem keeps the services empty. `pluginServiceStatus()` keeps its shape, since its readers compare it whole.
- The page keeps the last complete packaging, packaging choices and publication facts per app, in memory and in local storage, and fills them into a flagged answer. A complete answer replaces them; an app no longer listed drops them. The last complete plugins answer is kept the same way, and a flagged one never overwrites the saved copy.
- One wait reason drives the disabled actions: `rebuild` while components need a rebuild, else `refreshing` while services are absent. Build and Publish keep their place and label, disabled, with the existing guard tooltip; Activate, the Live version and Unpublish are disabled too, and the Live version dropdown says Refreshing.
- "Locked until rebuild." is removed: Publish and Build stay drawn with their last known values, so earlier builds can still be opened. The Rebuild toast and the status bar's Rebuild are unchanged; background rebuild and the toast's removal stay with their own work.
- Headset notices reuse design-system parts already in the panel: `Item` with the warning tone for the publication notice, `Badge` neutral and ok for the Quest status, and the toggle pill used by Dev server for WiFi, right-aligned in the same settings tools row.

## Risks / Trade-offs

- The kept facts can be older than the app's manifest after a change made in another window during a reload. The next complete answer replaces them, and Build and Publish stay disabled until it arrives, so nothing runs on them.
- A first visit with no saved facts during a reload still shows what the panel answers, as before.
