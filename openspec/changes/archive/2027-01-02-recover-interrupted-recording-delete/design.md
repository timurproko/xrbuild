## Context

Delete renames the raw file first and the metadata second, then removes both staged files. The metadata rename commits the disappearance from the list. The library lock already records the take and the holder's process and computer; older journal claims did not.

## Decisions

- Inventory remains read-only. After bounded retries, a missing entry does not hide other takes. Invalid or linked files still fail validation.
- Explicit recovery restores the raw file when the metadata rename did not happen and finishes removal when it did. It checks the ended lock, the matching staged names and the take's identity before touching files. A new Delete records its transaction suffix in the lock; recovery also recognizes the unambiguous layout left by older Deletes.
- Both legacy journal recovery and cleanup record who owns their exclusive claim. Only explicit recovery releases an ended local claim; offline confirmation does not override the claim. An empty old claim still requires investigation.
- Startup skips invalid journal names before resolving paths and keeps removing only eligible released journals of deleted takes.

## Risks / Trade-offs

- Unknown owners and conflicting files stay in place rather than risking a different take. This covers process exits, not sudden power loss.
