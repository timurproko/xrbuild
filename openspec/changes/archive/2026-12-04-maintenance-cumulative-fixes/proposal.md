# Maintenance cumulative fixes

## Why

Update crashed the whole panel on a workspace holding millions of ignored build files: its untracked-collision check
listed the entire worktree as one NUL-separated answer that exceeded the process's string limit. The dialog then showed
only "Failed to fetch", and both repositories were left half-updated.

The status bar also offers Restart, Rebuild and Update side by side although they are steps of one sequence: a
successful Update already rebuilds and restarts as needed, and a successful Rebuild already restarts. Offering the
lower steps while a higher one is pending invites running them in the wrong order.

The shortcut's startup dialog also carries a footer hint, "You can close this tab; setup keeps running", through every
running state. It repeats what the dialog already shows and gives no next step.

Choosing a platform on an app could appear to switch back: any project list reload that arrived while the choice was
still being saved redrew the selector from the server's old value, so people clicked again.

## What Changes

- Update's untracked-collision check asks Git only about incoming paths, in bounded command lines, and Git answers that
  nobody streams are no longer accumulated through the line splitter.
- The status bar shows only the highest-priority needed maintenance action: Update, else Rebuild, else Restart.
  After a failed Update the next lower needed action shows beside Update until an Update succeeds or is retried.
- The startup dialog no longer shows the setup-continuation hint; its footer text appears only with a failure.
- A platform choice that is still saving stays selected across background project reloads.
- The status bar's top line is visible again: the page's bottom fade no longer paints over it.
- An app's Hands preset no longer shows a long unavailability sentence under it; its status pill already explains.
- The Hands page applies its data, and so its tabs switch, even when each state read takes longer than its poll.
- Unselected segmented choices hover like a dropdown instead of looking nearly selected.
- The Build Embed toggle is no longer disabled while a platform choice saves; a choice made then is written after it.
- Hands tabs switch to icons when the preset icon would not fit, instead of pushing it outside the panel.
- Dev panel snapshots keep the published build folder of installed packages, so apps using three build there.
- Rebuild links again: the prerequisite test program now links the Windows sockets library it uses.

## Impact

- `packages/control-panel/src/update-checkout.ts`, `packages/control-panel/src/update.ts` and their tests.
- `packages/control-panel/ui/features/console/status-bar.js`, its unit and browser tests and README wording.
- `tools/panel-bootstrap/ui/` startup page and its browser test.
- `packages/control-panel/ui/pages/app.js` and a new platform switch browser test.
- `packages/control-panel/ui/design-system/design-system.css` and a new tab hover browser test.
- `packages/control-panel/ui/features/hands/hands-layout.js` and a new tab action browser test.
- `packages/control-panel/src/dev-workspace.ts` and its test.
- `native/host/CMakeLists.txt`.
- `control-panel` spec: the Maintenance status bar and startup hint requirements and new Update scaling and pending platform choice requirements.
