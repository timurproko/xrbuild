## Context

`tools/dev-panel/dev-panel.mjs` checks that the port is free, locks the snapshot, awaits `prepareDevSnapshot` and only then spawns the panel server. `prepareDevSnapshot` reports steps through a `log` callback; the file copy itself is silent. The panel UI already has a Loading card (`xrb-loading-card` with `xrb-progress-status` and `xrb-progress-spinner` in `design-system.css`).

## Goals / Non-Goals

**Goals:** a browser tab on the panel address shows progress during preparation and ends up in the panel, or on a clear failure, without a manual reload.

**Non-Goals:** making the copy faster; changing `--open` (the browser profile lives inside the snapshot, so it cannot open before the snapshot exists); a progress bar with a percentage (the total is not known without walking the source twice).

## Decisions

- **A temporary server in the launcher, on the same port.** It starts after the port check and closes, dropping its connections, before the panel server is spawned. The same address then serves the panel, so a tab opened early needs no new URL. Alternative: start the real server first and let it prepare; rejected because the server must not run without a workspace.
- **The page reuses the design system files.** The temporary server serves `design-system.css` and the fonts it needs from `packages/control-panel/ui`, and a small page with the app bar and the Loading card markup titled "Preparing". It serves that page for every document path, so a deep link survives. It is loopback-only, read-only and sends the same strict content security policy as the shortcut startup page.
- **One state endpoint.** `GET /api/preparing` on the temporary server answers `{ preparing: true, step, files, failed }`. The page polls it. Any other answer (the panel does not know that path) is the real panel, so the page reloads; a refused connection is the handoff gap, so it keeps polling. It is not `/api/ping`, so nothing mistakes the temporary server for a panel.
- **Progress comes from callbacks.** The latest `log` line (without its `[dev-panel]` prefix) is the step. `prepareDevSnapshot` gains an optional `progress(files)` callback that the tree copy calls per copied file; the launcher throttles nothing because the page only reads the latest count.
- **Failure stays visible.** On a preparation error the temporary server publishes the message and stays up until a page has read it, at most three seconds, then the command exits as today. The page stops polling and shows the message in place of the spinner text.

## Risks / Trade-offs

- The port is briefly free between closing the temporary server and the panel binding it → the page treats refused connections as "still starting" and keeps polling.
- A reused snapshot prepares in well under a second → the page may never be seen; that is fine.

## Hands dialog layers

### Context

The Hands page's Layers tab is assembled in `hands.js`: two `mountHandsPostprocessing` instances (correction filters and hand meshes), each with its own hidden picker, plus one combined Add layer picker and the "No layers yet." note wired up inline. The Apps dialog (`openHandsAdjust` in `app.js`) mounts only the hand-mesh instance, and `style.css` hides its picker and remove button, so nothing shows until a layer was added elsewhere.

### Decisions

- **One shared module, `hands-layers.js`.** It creates the combined picker, the empty note and the two section roots inside a container, mounts both instances and keeps the picker in sync. The caller passes the request functions and callbacks (`onLayer`, `onActivity`, `serialize`). The Hands page and the dialog both call it; the inline wiring leaves `hands.js` and its markup leaves `hands.html`. Alternative: copy the wiring into the dialog; rejected because the two would drift, which is how the dialog ended up different.
- **Styles follow the container, not the page.** The layer rules in `hands.css` that are scoped to `#hands-post-panel` move to a class the module puts on its container, so the dialog gets them too. The dialog-only rule that hides the picker and the remove button is deleted.
- **Same targets as the rest of the dialog.** Reads and writes go to the app's preset, or to the running copy while the app runs, exactly as the dialog's Transform and Display tabs do; correction uses `/api/hands/correction` the same way mesh uses `/api/hands/postprocessing`. Writes share the dialog's one queue.
- **The tab is named Layers** and keeps the `mesh` tab key, so a saved tab order still applies. The Display tab's tooltip that points at it says Layers.

### Risks

- The dialog's Display row reads the mesh layer from the first load only → it now follows `onLayer`, so adding or removing a layer in the dialog updates the row at once.
