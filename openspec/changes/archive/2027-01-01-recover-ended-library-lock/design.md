## Lock note

`.library.lock` is still created exclusively, and the holder still removes it when its work ends. Right after creating it the holder writes `{"version":1,"id":<take>,"owner":{"pid","startedAt","host"}}`, the same owner identity a binary take's head carries. Every caller names its take: Save and legacy assembly name the take being published, edits name the edited take, Play names the selected take and a still names its take. An operation given an invalid take ID refuses before it takes the lock, so a lock never names nothing.

## Release by explicit recovery

`recoverCapture` (and so `recover.mjs`) reads the lock before anything else. No lock: recovery goes on as before. Otherwise the lock is released only when all of these hold, and recovery refuses with the reason when one does not, leaving the lock as it is:

- it is a bounded single-link file holding a valid note (an empty or unreadable lock, such as an earlier version's, is an owner that cannot be checked);
- its host is this computer;
- its process has ended (a live PID refuses even if it may be reused; a liveness check that fails is an owner that cannot be checked);
- it names this take (the refusal names the take it does name).

While the ended lock is still in place, nothing else can be in the metadata stage, so recovery removes each `<id>.meta.json.partial-*` copy of this take: one that is already linked as the metadata, which completes that link and gives the metadata a single link again, and one never linked, which was never visible. It then reads the lock again and removes it only if it is byte-for-byte the note it judged. After that, recovery continues as before: a binary take's metadata is checked against its digest or the take is published under a fresh lock; a legacy journal is recovered from its manifest; an older saved take whose journal is gone, whose lock came from an edit or Play, is returned as it is.

## Rejected

- Releasing a lock by age, or without an explicit action: a slow Save is not an ended one.
- Releasing any ended lock from recovery of any take: recovery of the named take is what reconciles that take's interrupted publication.
- An offline confirmation for unknown locks, as journals have: an unknown lock has no generation to confirm.
- A recovery claim file: it would be one more lock that can be left behind.
