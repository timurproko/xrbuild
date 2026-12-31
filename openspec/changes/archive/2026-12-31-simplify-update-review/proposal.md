# Proposal

## Why

The Update dialog opened large and empty while it checked, with a disabled Update button, listed checkouts that had nothing new, repeated the counts under the title and showed a change's details as loose text that stretched the dialog.

## What Changes

- While it checks, the dialog is the small progress dialog the Loading card matches: spinner, "Checking for updates" and one line, with the corner close and no buttons. It then grows into the list without a jump.
- A checkout with nothing new is not listed, heading included. Nothing new at all, or a failed check, is still said plainly in the header.
- The line under the title is "Checked origin just now." with no counts.
- A change's Details folds like a job's output in Jobs, into the inset block with its copy button, scrolling inside its own height.
- The dialog is as tall as its list, up to the window's height.

## Capabilities

### Modified Capabilities

- `control-panel`: The Update review's checking state, what it lists and how its details show.

## Impact

The Update review (`rebuild-dialog.ts`, `update-review-view.tsx`), a dialog size easing in `panel-motion.js`, the review's styles, the Design Job progress page and the Update review tests.
