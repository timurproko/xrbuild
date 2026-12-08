## Context

`PackagedMesh::startImpl` reads `hand-mesh/mesh.json` from the install root, then a background thread hashes every
inventoried file and `mesh-supervisor.exe` with `hashFile`, which requires one link, no reparse point and no
directory. It then refuses unexpected files, and launches the supervisor from the install root inside a job. Any
exception becomes the generic reason "Packaged mesh runtime missing, unsafe or changed", visible to the page but not
logged.

A deployment agent that installs from a content-addressed store hard-links every file into the version folder: each
mesh file has two or more links (a shared zero-byte blob has hundreds). The check fails on the first file.

## What the single-link rule protects

The docs describe these checks as consistency boundaries for trusted installed code, not a sandbox against a
malicious same-user writer (`docs/hand-mesh-plugins.md`, `docs/user-prerequisites.md`). Within that model the rule
ensures that the verified bytes belong to this tree alone:

- No other name can change a file between verification and launch, or while the processor runs. A second link
  shares the bytes with a path whose owner, lifetime and write access the host cannot see (another version, a store,
  a user-writable folder); repair, update or cleanup through that path would change the executed bytes silently.
- Membership is exact: a file cannot be an alias of another inventoried or external file.

## Decision: option A, a private verified copy

1. Verify in place first, unchanged. If the only refusal is the link count of an inventoried file or the supervisor,
   switch to copy mode; every other refusal (hash, membership, reparse, path) still fails as today.
2. Copy destination: the packaged app's data folder (`logx::dataDir()`, the runtime user's LocalAppData known-folder
   child named after the exe, which already holds `logs`) plus `mesh\<generation>`, where `<generation>` is the
   SHA-256 of the exact `mesh.json` bytes. That hash pins every file hash and the supervisor hash, so a changed package
   gets a new folder. Ancestors are checked for reparse points.
3. Serialization: a named mutex in the session namespace, keyed by the hash of the canonical `mesh` folder (which is
   already per user), serializes every copy and reuse check of one app. Under the lock an existing generation is
   verified with the full check; if it passes it is reused.
4. Publication: copy into a uniquely named sibling work folder, streaming each source file and hashing the bytes read;
   a mismatch with `mesh.json` or an unexpected source file fails before publication. Each destination is created new
   (never overwritten). `mesh.json` is written last and the work folder is renamed to the generation name on the same
   volume. Files are not flushed one by one: every start verifies the full copy, so a torn copy after a power loss is
   detected and rebuilt. A crash leaves only a work folder, removed on a later start; cleanup removes reparse points
   themselves and never follows them.
5. Execution: the unchanged verification (single link, exact SHA-256 membership, no unexpected file, supervisor hash)
   runs on the published copy, then the supervisor starts from the copy with the copy as its root and working folder.
   The prerequisite factory receives the copy's `hand-mesh` root. No executed byte is read from the linked tree.
6. Repair: if a published copy fails verification (tamper, extra link, missing file), it is moved aside and rebuilt
   once in the same start; a second failure fails the mesh.
7. Retirement: under the lock, other generations in `mesh\` are renamed aside and removed. A generation still in use
   by a running process cannot be renamed and stays for a later start.
8. Budget: when a copy is needed the verification limit grows by a fixed copy allowance (15 minutes); the processor's
   preparation allowance is unchanged; Stop, owner loss and the consumer watchdogs cancel it. Progress is
   `copiedBytes / totalBytes` with `step: "runtime"` in the existing page state while Verifying; it extends no
   deadline. Older consumers see the compatible Preparing text.

Option A keeps the protection: executed bytes are single-link in a folder only this app writes, and are re-verified
before every launch. The linked install tree is only a byte source whose content is checked against `mesh.json`.
The copy lives in a same-user writable folder, which matches the documented model (Desktop installs are also
user-writable) and is not a new trust boundary.

## Logging

`fail`/`failLocked` record an internal cause next to the page reason. The host logs once per launch
`[mesh] Failed: <reason> (<cause>)`. The cause names the check and a package-relative file (for example
`linked file hand-mesh/assets/LICENSE (3 links)`), never an absolute path or the credential. The copy path logs
`[mesh] Private copy: <generation prefix> <files> files, <bytes> bytes, <ms> ms` or `reused`.

## Alternatives

- **B. One archive.** The packager emits the mesh closure as a single archive with its SHA-256 in `mesh.json`; the
  host unpacks it into the same generation folder with steps 3 to 8. It cuts members from about 8,000 to about 140,
  removes zero-byte and duplicate members and avoids store links altogether. The public part (archive payload format,
  host unpacking, neutral station-format target) can follow this change; the private station packager and the mesh
  plugin's package build move to the archive in a separate workspace task.
- **C. Allow links into the agent's store.** Rejected: path-based trust, store ACLs not checkable by the host, and the
  relay's GPU runtime would need the same exception.

## Risks

- Disk: about 1.1 GB per generation; retirement keeps one generation in steady state.
- First start time: copy plus hash, under its own allowance; later starts only hash (warm a few seconds).
- An unmerged long-lived branch edits `native/host` and the producer pin; the diff stays small to ease the rebase.

## Testing

Native `packaged-mesh-tests`: a fixture tree whose files are hard links into a separate store folder, with a
test-only data root. It must reach Ready through the copy, the copy files must have one link, a second start must
reuse the copy without copying, a tampered copy must be repaired, a hash mismatch in the linked tree must still fail,
and a cancelled copy must leave no published generation. The existing link-alias refusal stays. The producer pin test
must pass after re-pinning.
