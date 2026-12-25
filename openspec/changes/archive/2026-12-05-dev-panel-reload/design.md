## Context

Checked on `main` at `7067bac`:

- `serveStatic` (`packages/control-panel/src/http.ts`) reads the file on every request and sends
  `cache-control: no-store`, so a reload always gets current bytes. `server.ts` creates no file watcher.
- `EventHub` (`http.ts`) is the server-sent event stream every open panel page already listens to.
- `createServer({ developerMode })` in `server.ts` already distinguishes the development panel: it gates the
  Design menu entry and the `/design` route. The XR Build Dev shortcut and the repository-development commands set
  it.
- `runtime-mirror.ts` already watches a folder recursively with a debounce and a `stop()`; it is the pattern to
  copy. It and the app dev server are not changed here.

The investigation behind the source document inspected this code but ran no live session.

## Goals / Non-Goals

**Goals:**

- A saved panel stylesheet is visible in the open development panel without a page reload.
- A saved page or script never reloads the page under running work or unsaved input.
- An ordinary launch behaves exactly as today.

**Non-Goals:**

- A bundler or dev server for the panel UI, module hot replacement for panel scripts, or reloading server code.
- Any change to builds, installs, readiness checks, receipts or native preparation (see #133 and #131).
- Changing the app dev server or the core runtime mirror.

## Decisions

1. **Transport.** A new `assets-changed` event on `EventHub` carrying the changed paths relative to the UI folder,
   forward slashes. Alternative: a WebSocket or a dev server such as Vite. Rejected: the stream already exists and
   the panel UI is plain modules served as files.
2. **Watcher.** `fs.watch(uiDir, { recursive: true })`, debounced about 100 ms and coalescing paths, created in
   `createServer` only when `developerMode === true` and closed when the server closes. A watcher error is logged
   once and reload stops; the panel keeps running.
3. **Stylesheets.** For a changed `.css`, the client finds each `<link rel="stylesheet">` whose path matches,
   inserts a copy with a cache-busting query after it, and removes the old one on the copy's `load`. On `error` the
   copy is removed and the old one stays. A stylesheet imported by a changed file is handled by reloading the
   links that the page has; a path that matches no link falls through to decision 4.
4. **Pages and scripts.** Any other changed path shows one non-blocking notice, "Panel files changed", with
   Refresh. The client refreshes by itself only when all hold: no active job, no open dialog, no form field that
   differs from its saved value. Otherwise the notice stays until the person chooses Refresh. Repeated events
   update the same notice.
5. **One client module.** A single script in `ui/`, included by every panel page (`app`, Hands, Debug,
   Calibration, Design). It does nothing until the first `assets-changed` event, so ordinary launches, where the
   event is never sent, are unaffected.
6. **Notice component.** Use the existing toast from the panel design system
   (`packages/control-panel/ui/design-system/DESIGN-SYSTEM.md`); no new component.

## Risks / Trade-offs

- [An automatic refresh loses work the idle check does not know about] → The check is the conjunction in decision
  4; any page that cannot answer one of the three questions counts as busy and only shows the notice.
- [Editor save patterns fire several events per save] → Debounce and coalesce; a stylesheet swap is idempotent.
- [A recursive watcher on a large folder] → The UI folder is small and holds no `node_modules`; developer mode
  only.

## Migration Plan

Additive and developer-mode only. Rollback is reverting the pull request.

## Verification the implementer reports

Evidence to collect and report, in an isolated development panel (`tools/dev-panel/dev-panel.mjs`,
`docs/development.md`):

- Save a panel stylesheet with a partly filled form open: styles change, no reload, input kept.
- Save a panel script while idle, while a job runs and with unsaved input: refresh, notice, notice.
- Start the ordinary panel and change an asset: no watcher, no event, no notice.
- Each save starts no production bundle, native build or service install (job list stays empty).

## Code map (start here)

- `packages/control-panel/src/server.ts`: `createServer`, `opts.developerMode`, `uiDir`, the
  `serveStatic(res, uiDir, ...)` routes, and where the server closes its resources.
- `packages/control-panel/src/http.ts`: `EventHub.send`, `serveStatic`.
- `packages/control-panel/src/runtime-mirror.ts`: watch, debounce and stop pattern.
- `packages/control-panel/ui/`: `app.js` and the page scripts (`hands.js`, `debug.js`, `calibration.js`,
  `design-system.js`); find where each opens the event stream, how jobs and dialogs are tracked, and the toast.
- Tests: `test/server.test.ts` and `test/navigation-server.test.ts` for the server side, the `*-browser.test.ts`
  files for the client side, `test/runtime-mirror.test.ts` for the watcher test style.
- Name rule: no vendor, product or plugin name in core code, tests or docs (`docs/confidentiality.md`).

## Open Questions

None.
