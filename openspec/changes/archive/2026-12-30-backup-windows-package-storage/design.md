## Context

The host resolves the frozen package ID and Domain before it opens logs or starts CEF. It already rejects unsafe
path components and holds the selected directories open. Current same-root adoption treats Unity player logs and
older host files differently. This change replaces those package-only exceptions with one first-start rule.

## Goals / Non-Goals

- Keep old files in the exact resolved package root under `backup-<yyyyMMdd-HHmmss>`, without copying, deleting or
  overwriting payload entries. Start the new package with fresh logs and cache after the backup completes.
- Preserve the existing package layout, matching owner marker, legacy `dataFolder`, bare Host and panel override behavior.
- Do not use another storage root, write a ZIP, or add controls, prompts, device checks or a migration between roots.

## Decisions

1. Back up only a folder the current package selects. A complete matching owner marker skips backup; a complete foreign
   or invalid marker is refused. When the marker is missing or is an empty or truncated prefix for this identity,
   include the preexisting top-level entries in the backup, including that incomplete marker if present. An empty
   root can be claimed without a backup. Reserve the active transaction's note and new destination for recovery.
2. Before the first payload move, check the tree that will be backed up without following reparse points. Open a new
   dated directory exclusively and flush a progress note that records the destination and exact top-level names.
   Use same-volume renames that cannot replace an existing entry; reject unsafe paths, conflicting entries and
   invalid note contents. Check recovery paths as well as a fresh move. An unreadable note or missing recorded backup
   is an error, not permission to start another backup. Do not write app logs or cache before storage is ready.
3. On a move failure, record rollback intent and attempt to restore every entry already moved without replacement.
   Keep the note if rollback cannot complete. On restart, read the note and reconcile the original names against the
   source and backup. Finish a forward move in the same folder, or finish a rollback before starting a new attempt.
   If an entry is missing from both places or present in both, stop without choosing which is authoritative.
4. Commit only after all planned entries are in the backup. Publish and flush the complete owner marker before
   retiring the note, so interruption at finalization cannot mistake the completed backup for a new unowned folder.
   A restart after publication checks the committed state and retires the note without moving fresh app files.
5. Reuse the native App storage error dialog. A locked entry or unsafe path stops startup with the cause and no new
   app data. Keep the existing title and dismissal, with no change to the panel.

## Verification

- Native Windows tests use disposable folders and verify Unity files, older host files, a real lock that prevents a
  later move, a reparse point, and continuation from a partly completed move. Assert old file contents and locations,
  whether the owner marker was completed, and whether a second launch avoids another backup. Preserve the existing
  protection for foreign owners and the standalone Host.
- The extracted built-package fixture starts the real host over an existing Unity folder. It checks the dated
  backup's bytes, the original entry's absence, the new marker and fresh logs, and reuse on another launch.
- Publish the change for its focused PR checks, then use the hosted native CI lane for the compiled host and real
  package fixture. Demonstrate that the changed tests reject the previous in-place adoption and complete the required
  repeat rounds after CI. Include the native producer review record and refreshed fingerprint for the final inputs.
- The successful path adds no app view; the existing App storage dialog gains a failure case. Capture the old
  startup result and the new refusal with the same disposable locked-file setup and Windows appearance. Use no real
  package data, device, signing keys or private installer.
