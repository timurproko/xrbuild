# Design

## Context

The working implementation is an uncommitted live diff on an older primary checkout. The task branch starts from the three merged portable Run changes. Read the primary tree only to capture the scoped diff and new source/tests; all integration and tests run in the task worktree. The sandbox and live panel are not inputs to publication.

## Goals / Non-Goals

- Deliver the reviewed live behavior in independently understandable commits, then add the shared Update error dialog as a separate final implementation commit.
- Preserve the portable Run model, revisions, inline preset UX, update safety, audited setup resources and existing launcher return behavior.
- Do not modify the primary working tree, its live app sources or managed copies, restart its panel, introduce native-host changes, or include local reports or proof fixtures in the PR.

## Decisions

1. **Port at the hunk level.** Replay the scoped tracked patch and allowlisted new files from scratch, instead of copying whole files over the current base. In `server.ts`, combine discovery admission and reader shutdown with the new Run settings and preview routing/cleanup. In `app.js`, reapply the page/read retry behavior through the current Run settings request layer. The older `run-presets.js` reload hunk predates the new preset owner; port its read recovery intent through the unified settings view rather than bringing back its removed store or API.
2. **Constrain binary path changes.** Recognize share-only strings using token boundaries, including pipe-delimited metadata. For Radiance RGBE, validate the header and every modern RLE scanline before excluding only the raster from the ordinary author verdict; malformed and unsupported layouts fall back to the full binary scan. Keep metadata, trailing data, branding, protected-root checks and exact supplier evidence in scope. Use synthetic fixtures, not a private asset.
3. **Keep drawer styles out of the setup cascade.** Load the drawer layout only at console mount. Retain the current base's audited resource bytes and pins, rather than copying the old base's shared CSS or repinning to make a local build pass.
4. **Separate discovery reads and actions.** Independent reads bypass discovery. Provisional inventory can use previously loaded metadata without calling stale services; reads needing fresh data wait on the same scan. Only fresh-service actions retain the deadline. The client handles provisional inventory and legacy refusal with a polling/backoff status and refresh, never by replaying a write. Test the current Run settings endpoints as well as Apps so the integration doesn't regress preset admission or leave a stale view.
5. **Keep the X in the presentation layer.** Use current fullscreen viewport size and device pixel ratio, not the WebGL quality setting. Reuse the scene cursor in each eye; for mono composite the hit-transparent cursor artwork over the DOM control. Use a modal-owned Kit interactor, complete UI groups, and a release barrier instead of moving the close hit region into hand interaction or altering the launcher flow.
6. **Carry structured Update failure details end to end.** The checkout refusal has the full path list before emitting a short message; retain that structured evidence through the per-repository and terminal results and combine it with pending steps. Do not recover it from truncated summary text or limited job lines. Use a reusable native error dialog with the existing monospace/copy primitives for generic errors and terminal failed Update. Preserve success, progress, cancellation and restart flows. Retry is explicit and reuses the existing action without duplicate submission; Close only dismisses. Exercise the exact component in the gallery, not a visual copy.

## Risks / Trade-offs

- The portable cutover removed APIs that existed when the live patch was written. Resolve three-way conflicts semantically and check current cutover, preset menu and delivery parity tests in addition to the handoff's focused suites.
- Progress and terminal failure use different presentations. Test focus, Copy, Close, Retry and partial success in the real browser; ensure a real failure isn't mistaken for a restart refusal, or vice versa.
- Feature detection and simulated displays verify rendering and input geometry but are not a physical 4K or stereo panel test. Keep that manual check in the handoff.

## Migration Plan

Land via the PR; leave the active primary checkout untouched until the person is ready to reconcile the live edits. Server code needs the panel's normal idle restart to load. App runtime changes are picked up when an app is rebuilt and run with its refreshed runtime copy. No workspace data migration is introduced by this patch.
