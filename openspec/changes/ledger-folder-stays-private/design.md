## Context

The cleanup ledger lives in `<home>/.xrb/maintenance/cleanup-pending-v1.json` and lists paths for owners' executors to delete. Before every write it requires its folder to be owned by and open only to the current user. A missing folder is created restricted under a staging name and renamed into place; an existing folder is verified and never re-permissioned, because re-permissioning would make whatever others wrote into it look private.

`pnpm panel:dev:clean` runs `migrateLegacyTestTemps` after the sandbox wipe. On a home with no sandbox result to record, the ledger has not created its folder yet, and the migration created `.xrb/maintenance` for its receipt with a plain `mkdir`. On Windows that folder inherits its parent's access list. Below a second NTFS drive's root that list grants authenticated users Modify, so the folder is open to every signed-in user and the ledger refuses it on every later write.

`retryPendingCleanup` reads the ledger and runs executors on its rows before it calls the locked write that checks the folder.

## Goals / Non-Goals

**Goals:** The wipe never makes the ledger folder; a home where it already did gets a private ledger folder at the next ledger write without trusting anything in the open one; a retry never runs rows from an open folder.

**Non-goals:** Showing the recovery in the panel or in `pnpm cleanup:pending`; deleting the set-aside folder; checking the ledger folder when pending cleanup is only listed, which runs nothing.

## Decisions

- **Move the receipt, not the creation.** The receipt is not private data and the test runner does not depend on the panel's private-storage code. It goes to `.xrb/state/`, where workspace receipts already live. The old location is still read, so a completed pass is not repeated; it is never written.
- **Set aside only on a verdict.** `privateRestriction` throws `NotPrivateError` only when its check read the folder and found another owner or another account's access: exit 2 or 3 from the Windows script, or another owner or group or other mode bits on POSIX. A script that failed to run throws a plain error and the folder stays refused, so a missing PowerShell never costs a private ledger.
- **Rename aside, never read or delete.** The open folder is renamed to `<folder>.not-private-<UTC time>-<8 hex>` beside it, then a new folder is created through the existing staging path. The old ledger may have been written by anyone, so its rows are not carried over. The folder stays for the user to review, since it may hold files others wrote.
- **Move only the folder that failed.** Its device and file identity are read before the check and compared again before the rename. A folder another writer has since put in place is checked again instead. Up to four rounds of create, check and set aside cover writers racing the same recovery.
- **An empty stage or none.** The staging folder has its parent's access until restricted, and below a second drive's root others may add files to it meanwhile; those keep their writer as owner. A stage that holds entries after restriction is left in place and the write fails.
- **Retry checks first.** `retryPendingCleanup` runs the same folder protection before its first read, so an open folder is set aside before any row reaches an executor.

## Risks / Trade-offs

- Pending items in a set-aside ledger are no longer retried. Owners find most of them again on their next pass; anything else stays in the set-aside folder for review.
- A home that completed the migration only in a folder now set aside runs the one-time migration once more. It removes only exact source-proven fixture names, as before.
- The recovery is silent apart from the set-aside folder's name and the documentation.
