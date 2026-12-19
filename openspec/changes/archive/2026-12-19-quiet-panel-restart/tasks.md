# Tasks

## 1. Quiet restart

- [x] 1.1 Add `ready` and `uiRevision` to `/api/ping`; cover them in `ui-revision.test.ts`.
- [x] 1.2 Replace the Restarting dialog and its handoff overlay with the status-bar label; pause sending controls; cover in `restart-browser.test.ts`.
- [x] 1.3 Resume Apps, Plugins and Settings in place on an unchanged `uiRevision`; reload other pages with the view saved and restored.
- [x] 1.4 Turn a failed or over-30-second restart into the notice with Restart and Close.
- [x] 1.5 Update `docs/development.md` and the design-system notes.
