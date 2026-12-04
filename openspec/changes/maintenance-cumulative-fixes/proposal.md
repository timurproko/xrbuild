# Maintenance cumulative fixes

## Why

Update crashed the whole panel on a workspace holding millions of ignored build files: its untracked-collision check
listed the entire worktree as one NUL-separated answer that exceeded the process's string limit. The dialog then showed
only "Failed to fetch", and both repositories were left half-updated.

The status bar also offers Restart, Rebuild and Update side by side although they are steps of one sequence: a
successful Update already rebuilds and restarts as needed, and a successful Rebuild already restarts. Offering the
lower steps while a higher one is pending invites running them in the wrong order.

## What Changes

- Update's untracked-collision check asks Git only about incoming paths, in bounded command lines, and Git answers that
  nobody streams are no longer accumulated through the line splitter.
- The status bar shows only the highest-priority needed maintenance action: Update, else Rebuild, else Restart.
  After a failed Update the next lower needed action shows beside Update until an Update succeeds or is retried.

## Impact

- `packages/control-panel/src/update-checkout.ts`, `packages/control-panel/src/update.ts` and their tests.
- `packages/control-panel/ui/status-bar.js`, its unit and browser tests and README wording.
- `control-panel` spec: the Maintenance status bar requirement and a new Update scaling requirement.
