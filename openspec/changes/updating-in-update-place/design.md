## Context

The status bar shows `Updating...` with the Reloading spinner while an `update` job is queued or running, and hides its
Rebuild and Update items while that label shows. The specification named this only for a bar showing Rebuild.

## Goals / Non-Goals

**Goals:** The bar showing Update for new commits also gives way to `Updating...` while that Update runs.

**Non-goals:** Change what needs or blocks Update, the Update job, or Restart under More.

## Decisions

- `Updating...` takes the place of whichever maintenance item the bar showed, Rebuild or Update, so the label stands where
  the item was and nothing beside it moves.
- When the Update ends, Update shows again only if the panel's latest remote check still finds new commits.

## Risks / Trade-offs

- While an Update runs, Update cannot be pressed from the bar; pressing it then was refused, and Jobs shows its progress.

## Validation

Capture the status bar with Update showing and with its Update running, before and after. The status bar Rebuild browser
test checks that Update hides as its job starts, `Updating...` and its spinner stand where Update was, and Update returns
when the job ends while the commits are still new.
