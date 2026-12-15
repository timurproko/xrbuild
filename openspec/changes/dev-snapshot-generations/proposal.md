# Proposal

## Why

A development refresh can finish copying several gigabytes and then lose the new copy when a directory handle prevents renaming the old one. Preparing directly at the new snapshot's permanent path lets refresh publish by changing one small receipt rather than renaming either tree.

## What Changes

- Give each first launch and refresh a unique generation, with saved paths bound directly to that generation. Update the current-generation receipt atomically only after workspace and runtime preparation succeed.
- Reuse the selected copy on ordinary launches, including adoption of an existing legacy snapshot in place. Keep the previous copy as the one reported recovery backup; defer and report cleanup if obsolete directories are locked.
- Extend the shared lease, shortcut port matching, identity-preserving cleanup, help and documentation to cover both layouts without changing the existing switch rules or the read-only source rule. Publication requires a verified signing-store commit where applicable, not a write to the previous copy.

## Capabilities

### Modified Capabilities

- `control-panel`: Development snapshot publication, legacy adoption, retention and managed cleanup.

## Impact

Development workspace preparation, the launcher, sandbox lease and cleanup, development signing continuity, focused tests and development documentation. No native interfaces or dependencies change.
