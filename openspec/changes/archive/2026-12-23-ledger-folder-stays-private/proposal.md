## Why

`pnpm panel:dev:clean` records its one-time test-temp migration in `<home>/.xrb/maintenance`, the cleanup ledger's folder, and created that folder with a plain folder creation. Below the root of a second NTFS drive the folder then inherits modify access for every signed-in user. The ledger refuses such a folder, so on that home every cleanup record failed with "Cleanup ledger folder is not private local state", and nothing ever repaired it. A retry of pending cleanup also read the open folder's ledger and ran its rows before any write checked the folder.

## What Changes

- The migration writes its receipt to `<home>/.xrb/state/test-temp-migration-v1.json`. A receipt at the old place still counts as a completed pass.
- When the check reads a ledger folder and finds another owner or access for others, the next ledger write or retry moves that folder aside unread as `<folder>.not-private-<time>-<id>` and creates a new private folder. A check that could not run, or a link, is still refused.
- A pending-cleanup retry checks the ledger folder before it reads the ledger.
- A newly created ledger folder that already holds entries once restricted never becomes the ledger folder.
- `docs/development.md` describes the receipt location and the recovery.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the development wipe keeps its receipt out of the ledger folder, and an open ledger folder is replaced without trusting its ledger.

## Impact

`tools/test-runner/legacy-temp.mjs`, `packages/control-panel/src/cleanup-pending.ts`, `packages/control-panel/src/private-storage.ts`, their tests and `docs/development.md`. Pending items listed by a set-aside ledger are no longer retried; the folder stays for review.
