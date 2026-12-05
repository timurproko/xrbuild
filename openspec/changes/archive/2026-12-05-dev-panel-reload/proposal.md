## Why

The panel serves its own browser assets as plain static files with no watcher (`serveStatic` in `http.ts`,
`cache-control: no-store`). An edit to a panel stylesheet or script is visible only after a manual page reload,
which also discards open dialogs and unsaved form input. Apps already have live feedback through their dev server
and the core runtime mirror; the panel's own UI has none, although it is edited often.

This is the first of three outcomes proposed in `XR Build: architecture analysis and proposed rebuild plan`. It
was split out of `incremental-rebuild` (#133) because it depends on no other open pull request.

## What Changes

- Only when the panel runs in developer mode, it watches its own browser asset folder and tells open pages which
  files changed.
- A changed stylesheet is swapped in place once the replacement has loaded; the page is not reloaded.
- A changed page or script shows a refresh notice. The page refreshes by itself only when no job is active, no
  dialog is open and no form holds unsaved input.
- Ordinary launches get no watcher and no notice. Server-side changes still need Restart.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the development panel reloads its own browser assets.

## Impact

- `packages/control-panel/src/server.ts` (watcher, developer mode only), `http.ts` (`EventHub` event),
  `packages/control-panel/ui/` (one shared client module, loaded by every panel page), `docs/development.md`.
- Unchanged: the app dev server, the core runtime mirror, every build, install and native path, and ordinary
  launches.
- No file overlap with #131 or #132. #130 edits `panel.ts` and `dev-workspace.ts` in unrelated places.
