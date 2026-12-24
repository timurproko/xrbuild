# Tasks

Targeted tests only, from the task checkout root in Git Bash with an owned `.artifacts/s` scratch parent (as in
`archive/2026-12-17-run-preset-settings/tasks.md`): `export XRB_TEST_ROOT="$(node -p "require('node:fs').realpathSync('.artifacts/s')")"`,
`--path-tail=0` for pure tests, `160` for store tests, `176` for browser tests, `--test-concurrency=1` for browser files.

## 1. Store names and checked action

- [x] 1.1 In `src/portable-run-store.ts`, require one visible character in new and renamed names (add/rename input only; stored names still load) and return `action` from `checkEdit`, used by `mutatePortableRunLibrary`.
- [x] 1.2 Apply the same visible-character rule in the Save/rename dialog of `ui/features/shell/preset-menu.js` for the Run menu.
- [x] 1.3 Cover zero-width, joiner and BOM-only names, a stored legacy name, and an edit object mutated during a pending call in `test/portable-run-store.test.ts`, and the Run menu rule in `test/run-preset-adapters.test.ts` (the shared dialog rule is opt-in for Run).

## 2. Replaced app folder reset

- [x] 2.1 Name the document path with `reason: 'app-replaced'` in both ownership refusals of `src/portable-run-store.ts`, and add `resetReplacedPortableRunApp` that removes only foreign-owned documents (working copy and companions) at the revisions it read.
- [x] 2.2 Add `POST portable-run/reset` (`confirm: 'replaced-app'`, refused while running) in `src/run-settings-api.ts`, and a Reset Run settings action on that refusal in the Settings card (`ui/pages/app.js`, `ui/shared/models/run-settings-state.js`).
- [x] 2.3 Cover recreated folder, reset, nothing-to-reset, own/unreadable documents untouched, the confirm token and running refusal in `test/portable-run-store.test.ts`, `test/run-settings-api.test.ts` and `test/run-settings-state.test.ts`.

## 3. Debug library refresh and Publish order

- [x] 3.1 In `src/server.ts`, send `run-settings-changed` after a successful non-GET `/api/debug/presets*` request.
- [x] 3.2 In `src/panel.ts`, refuse an unconfigured publisher in `publish()` before `admitDelivery`.
- [x] 3.3 Cover the event and a Run after a Debug edit in `test/run-operation-api.test.ts`, and the Publish order (no admission for an unconfigured destination) in `test/publisher-configuration.test.ts`.

## 4. Debug overlay Off ordering

- [x] 4.1 In `src/run-settings-api.ts`, save Off before a current 0→n selection write (write and apply, only when the request's revisions are the shown ones) when the overlay is On, and retry the Off on a stale local revision (two retries).
- [x] 4.2 Cover refused selection after Off, a stale choice that writes nothing, and a concurrent local write while emptying in `test/run-operation-api.test.ts`.

## 5. Settings page follow-ups

- [x] 5.1 Disable the Run presets button while the app runs (`ui/features/apps/run-presets.js`, `ui/features/shell/preset-menu.js` `disabledReason` option) and refresh it on run state.
- [x] 5.2 Pass `runBlocker` to `ui/features/console/console-debug.js` and disable Run with hand timeline with its reason.
- [x] 5.3 Track queued value edits (edit, clear, apply, monitor, platform) separately in `ui/shared/models/run-settings-state.js` and gate the post-Save Apply on them.
- [x] 5.4 Remove `runSummary` and `runSummaryDisplays` from `ui/shared/models/run-page-model.js`, its `.d.ts`, `test/run-page-model.test.ts` and the unused page chip fixture, and update `docs/development.md`.
- [x] 5.5 Cover the disabled button in `test/settings-run-lock-browser.test.ts`, the timeline blocker in `test/console-debug-timeline.test.ts`, and Save with a queued overlay write or value edit and the fenced Apply's ignored stale 409 in `test/run-preset-adapters.test.ts`.
