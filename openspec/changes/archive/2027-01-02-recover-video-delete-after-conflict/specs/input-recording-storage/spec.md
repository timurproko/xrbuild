## MODIFIED Requirements

### Requirement: Explicit recoverable partials

Owned journals, and a binary take that is its own journal, SHALL retain checksummed bounded prefixes and durable generation/phase checkpoints. Recovery SHALL require an explicit action and established owner inactivity or explicit scoped offline confirmation. It SHALL preserve an honest incomplete reason, never invent input or silently reclaim unknown locks. Passive inventory SHALL NOT recover, promote or delete partials, except as Verified journals are removed states.

#### Scenario: Torn journal after crash
- **WHEN** explicit recovery finds a torn or invalid tail after a valid prefix
- **THEN** it can publish only the verified usable prefix as incomplete, retaining original evidence and recovery provenance
- **AND** it preserves damaged journals until explicit cleanup

#### Scenario: Active or uncertain owner
- **WHEN** a take is owned by a live process, ownership is unverifiable, its owner note does not match it or the manifest/lock generation changed
- **THEN** ordinary recovery refuses rather than taking over its files

#### Scenario: Finished take whose metadata was not saved
- **WHEN** a take has its seal but no metadata and its writer has let go of it (its owner note is gone, or its owner has ended)
- **THEN** recovery publishes it under its own name even while the panel still runs, and refuses while the writer may still hold it; a writer that ended inside Save no longer holds it, so its sealed take is recovered once its owner is confirmed dead and no conflicting lock is held

#### Scenario: Repeated recovery after commit
- **WHEN** recovery is repeated after metadata publication but before journal cleanup
- **THEN** it returns the same committed item after identity/hash checks without another UUID or row

#### Scenario: An older journal claim outlives its holder
- **WHEN** legacy recovery or journal cleanup ends while holding the journal claim
- **THEN** explicit recovery of that take releases the claim only if it identifies an ended process on this computer
- **AND** a live, remote, mismatched, empty or unreadable claim is left untouched, even with offline confirmation

### Requirement: Verified journals are removed

A journal SHALL be removed after its take is published and verified, and with the take on Delete, only if the manifest is released at its published phase, not recovered or under recovery, neither lock exists and the manifest hash matches the take file. At startup, the hash match is not required for an otherwise eligible journal when both its take file and metadata are absent. This SHALL NOT change saved takes.

#### Scenario: Verified journal after save
- **WHEN** a take has published and verified
- **THEN** its journal folder is removed

#### Scenario: Journal that is not proven
- **WHEN** a journal is live, unreleased, recovered, owned, locked or its hash differs from the file's
- **THEN** it is left for recovery

#### Scenario: Delete that cannot finish
- **WHEN** a take's still cannot be removed during Delete
- **THEN** the take is left whole so Delete can be retried

#### Scenario: Startup scans for journals of deleted takes
- **WHEN** Recorder startup encounters a non-UUID journal directory before a released, eligible journal whose raw file and metadata are gone
- **THEN** it leaves the non-UUID directory untouched and continues scanning, removing the eligible journal without recovering it

### Requirement: A library lock left by an ended process

The library lock SHALL name the take its operation is on and the process and computer that hold it. Explicit recovery of that take SHALL release a lock whose holder is on this computer and has ended, after removing the metadata copy that holder staged for the take, and SHALL then return the take (publishing it if it was not yet published) or report a committed Delete. Recovery SHALL NOT take over any other lock.

#### Scenario: A process ends inside Save's metadata stage
- **WHEN** a process ends while it holds the library lock in Save, before or after the take's staged metadata is linked into place
- **THEN** every operation that takes the lock reports the library busy until explicit recovery of that take releases it, and recovery leaves no staged metadata copy, publishes the take once and lets the library be edited again

#### Scenario: A lock recovery cannot release
- **WHEN** the library lock is live, held from another computer, left by another take's operation, empty or unreadable
- **THEN** recovery refuses with the reason and leaves the lock, the staged metadata and the take as they are

#### Scenario: Delete ends between the two renames
- **WHEN** a process ends after staging the take file but before renaming its metadata
- **THEN** passive inventory still shows every other take and does not change the files
- **AND** explicit recovery for that take restores the staged file without overwriting conflicting files and releases the ended local lock

#### Scenario: Delete ends after the metadata rename
- **WHEN** a process ends after staging the metadata and before removing all of its staged files
- **THEN** explicit recovery for that take removes only the verified staged files, reports it deleted and releases the ended local lock without publishing another take
