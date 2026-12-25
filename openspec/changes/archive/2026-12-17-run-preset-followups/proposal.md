## Why

The three merged Run preset PRs (#233 store, #235 cutover, #234 Settings) left review FOLLOW-UP findings: small correctness gaps in the
portable store, the server's Debug and Publish paths, and the Settings page. Each is minor alone; together they leave stale receipts,
an unrecoverable refusal and a few controls that ignore the rules the specs already state.

## What Changes

- Store: preset names need at least one visible character; the checked edit carries its own action, so a caller changing its edit
  object during a pending call cannot change the operation.
- Store and server: a recreated app folder's refusal names the document, and an explicit, revision-bound Reset replaces only another
  folder's Run documents for that app; Settings offers it on that refusal.
- Server: a Debug library change tells open pages to read their Run settings again, so the next Run is not refused as stale; Publish
  refuses an unconfigured destination before it admits Run settings.
- Server: the Debug overlay Off transition is written before a selection that chooses layouts after none, and retried on a stale local
  revision when a selection empties, so a refused Off cannot leave a reselection with the overlay On.
- Settings page: the Run presets button is disabled while the app runs; the console's Run with hand timeline follows the Start blocker;
  the post-Save Apply is skipped only by a queued edit of the values; the dead `runSummary`/`runSummaryDisplays` model is removed.

Out of scope (skipped, see design): device acceptance, the older host's 10 s primary-screen window, and #235's console Debug chooser
item, which #234 already resolved by removing that chooser.

## Capabilities

### New Capabilities

### Modified Capabilities

- `control-panel`: preset name rule, replaced-folder Reset, Debug library refresh of Run receipts, Publish destination order, Debug
  overlay Off ordering, Run presets lock while running and the hand timeline Start blocker.

## Impact

`packages/control-panel`: `src/portable-run-store.ts`, `src/run-settings-api.ts`, `src/run-local-settings.ts`, `src/panel.ts`,
`src/server.ts`, `ui/features/apps/run-presets.js`, `ui/features/shell/preset-menu.js`, `ui/shared/models/run-settings-state.js`, `ui/features/console/console-debug.js`, `ui/pages/app.js`,
`ui/shared/models/run-page-model.js` (+ `.d.ts`) and their targeted tests. No stored format, route removal or plugin contract change.
