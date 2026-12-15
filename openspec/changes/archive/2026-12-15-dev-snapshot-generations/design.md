# Design

## Context

`prepareDevSnapshot` currently builds a `.preparing-*` tree with paths rebased to the plain snapshot root, then renames the old root and the prepared tree. The launcher runs required application/native preparation separately after that swap. The same checkout-wide lease is held through preparation, serving, cleanup and in-panel restart. The collector groups the plain root, legacy backup siblings and that lease.

## Goals / Non-Goals

- Publish a prepared snapshot without moving either the old tree or the new one; keep selecting the exact same writable copy on a normal launch.
- Keep existing launch/port admission, read-only source selection, signing isolation and cleanup ownership checks. An external filesystem handle is not an active panel lease and must not be a prerequisite for publication.
- Do not automatically start an older snapshot after a failed launch, change the normal plugin/runtime freshness policy, or expand the explicit cleanup boundary.

## Decisions

1. **Use sibling generations under a stable group key.** If the configured snapshot storage is `<group>`, its physical generations are `<group>.g-<uuid>`. The sibling `<group>.current.json` is the authoritative selection; `<group>.lock` remains the lease used by legacy wrappers, new wrappers and cleanup. Siblings, rather than a new container at `<group>`, let a legacy snapshot at `<group>` remain intact without nesting or moving it. Distinguish the group root from the actual generation root throughout startup and cleanup; the serving child and its home use the latter, while signing lineage and the lease use the former.
2. **Publish one small receipt.** Record the exact current member and the previous member with its creating invocation in the same versioned receipt. Validate bounded, plain metadata, exact group membership, source and ownership; never select the newest folder by timestamp or fall back from an invalid pointer. Build the new workspace, home, embedded settings, native receipts and package metadata at their final paths. Run required application/native preparation in that generation before atomically replacing the pointer with a same-directory temporary file. No whole snapshot directory is renamed. Leave the prior receipt unchanged on failure and clean up only the candidate, reporting any undeleted candidate without masking the original failure. Record ownership early enough to identify interrupted candidates without serving them.
3. **Retire older copies after readiness.** The creating invocation retains the previous member. After its own child is ready, run best-effort cleanup for obsolete copies; the next distinct successful start also expires the designated recovery copy. Adapt `pruneBackupsForRefresh`'s role so it no longer gates publication on deleting an older directory. Multiple physical leftovers can coexist temporarily if cleanup is refused; only one is designated as the recovery backup. Report and retry the leftovers while continuing independent safe removals. Integrate both layouts into explicit cleanup, orphan collection and cleanup bookkeeping, rechecking group membership under the shared lease. Never delete on a name match alone or follow a member or pointer outside the boundary.
4. **Preserve signing continuity independently of directory movement.** Commit and readback-check legacy development identities in the private store before switching away from the copy being replaced. The old tree's migration receipt is diagnostic, not disposal authority; refresh does not write it, and its absence or a locked receipt never weakens store verification before deletion. Bind all generations to the stable group lineage and verify both that binding and the actual generation used by the child. Never copy signing material into a generation, change the private store location, or weaken real-signing exclusions.
5. **Resolve shortcut identity at probe time.** The dependency-free repository shortcut keeps a stable group target even before the pointer exists. Each port probe resolves the checked current selection, falling back only to the legacy location when no pointer exists. Match the exact checkout and both workspace and project paths, never merely a generation-shaped path or another group's current child. Pass through the original signing home rather than substituting the snapshot target for it.

## Risks / Trade-offs

- A failed pointer replacement can still prevent publication, but does not rename, alter or deselect the previous tree. A spawn/readiness failure after publication leaves the recovery copy available and does not consume its expiry.
- Sharing refusals may temporarily take more disk than one current and one backup. Report the exact retained paths, retry on a later ready launch, and leave the existing explicit idle-group wipe available. A provenance refusal retains the only possible key copy rather than silently deleting it.
- Keep partial generations, missing members and invalid metadata distinct. Only a validated selection can be launched; uncertain ownership remains outside automatic deletion.

## Migration Plan

Resolve an unversioned group's validated legacy `snapshot.json` when no pointer exists. Adopt that same physical path on a successful ordinary launch, preserving its settings and any valid existing backup record. A refresh can instead publish a new generation and name the legacy path as its backup. Mixed groups continue to honor legacy backup and lock rules; newly created groups do not create a plain snapshot tree. No destructive migration or changes to the source workspace are needed.
