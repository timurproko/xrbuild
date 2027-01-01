## Why

Save, edits, Play and a tile's still hold the Recordings library lock while they change the library, and only the holder removes it. A process that ends inside one of them leaves the lock behind: every later Save, edit and Play reports the library busy, and nothing can tell that lock from one still in use, so nothing may release it.

## What Changes

- The library lock names the take its operation is on and the process and computer that hold it.
- Explicit recovery of that take releases a lock whose holder is on this computer and has ended. It first removes the metadata copy the holder staged for the take, then returns the take, publishing it if it was not yet published.
- A lock that is live, held from another computer, left by another take's operation or unreadable (including the empty lock of an earlier version) stays exactly as it is, and recovery refuses with the reason.

## Impact

- Affected spec: `input-recording-storage`.
- Affected code: the hand-recorder plugin's library lock and explicit recovery.
- Documentation: the hand-recorder README.
