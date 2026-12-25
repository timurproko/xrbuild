# Design

## Context

The site's inventory records Launcher as ID `31cb8491-…` with an empty slug and UI Kit as `bc7aeb26-…` with slug `ui-kit`. Embedded README says the sources carry no live publication identities, so the identity belongs in the selected workspace.

## Decisions

- Adopt from the destination's own inventory at panel start, matched by route (the Launcher is the root route, so a slug from its name never finds it). The result is saved into the app's working copy like a first Publish save.
- Record each adopted app in the workspace so a later choice of publisher, slug or ID is never overwritten.
- Keep the person's selected publisher; only the ID and the destination's route change.
- Write the whole publication when the shown one has an ID the written manifest lacks, instead of changing the field diff, which stays correct for every other edit.

## Risks / Trade-offs

A site that serves an unrelated app at route `ui-kit` has that identity adopted until the person changes it. Adoption never runs without a reachable, configured destination.
