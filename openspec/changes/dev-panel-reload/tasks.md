## 1. Developer-mode asset watcher

- [x] 1.1 Watch the panel's browser asset folder in developer mode, debounce and coalesce changes, and send an `assets-changed` event with the changed relative paths.
- [x] 1.2 Close the watcher with the server and keep the panel running after a watcher error, with tests that an ordinary launch creates no watcher and sends no event.

## 2. Stylesheet swap

- [ ] 2.1 Add one client module, loaded by every panel page, that replaces a changed stylesheet once its replacement has loaded and keeps the old one on error.
- [ ] 2.2 Add a browser test that a saved stylesheet applies without a page reload and a partly filled form keeps its input.

## 3. Refresh for pages and scripts

- [ ] 3.1 Show one refresh notice for any other changed asset, using the existing toast.
- [ ] 3.2 Refresh automatically only with no active job, no open dialog and no unsaved input, with browser tests for the idle, running-job and unsaved-input cases.
- [ ] 3.3 Describe the development reload and its limits in `docs/development.md`.
