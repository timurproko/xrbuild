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
   first 16 hex characters of the SHA-256 of the exact `mesh.json` bytes. That hash pins every file hash and the
   supervisor hash, so a changed package gets a new folder. The copy keeps the exact `mesh.json` bytes and a copy whose
   `mesh.json` differs counts as changed, so the short key never admits other inputs. Ancestors are checked for
   reparse points.
2a. Path length: the host itself copies, verifies, renames and removes through extended-length (`\\?\`) paths, so
   its own work is not bound by MAX_PATH. The processor gets plain paths and may not be long-path aware (an embedded
   Python without the system long-path setting is not). Before copying, the host computes the longest plain path of
   the published copy and refuses a runtime over 259 characters with the cause `Private mesh copy path too long: <n>
   characters for <file> (limit 259)`; nothing is copied, so a refused package costs no copy on any start. Worst case
   in the field: copy root `LOCALAPPDATA\<exe name>\mesh\<16 hex>\` is LocalAppData + exe name + 24 characters, and
   the deepest runtime file is about 150 characters below the version folder: 60 + 13 + 24 + 150 = 247 characters for
   a 60-character LocalAppData and a 13-character exe name (the field machine's 33-character LocalAppData gives 220).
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
   No executed processor or supervisor byte is read from the linked tree. Known gap: the prerequisite factory is
   created before verification and still receives the install's `hand-mesh` root, so a mesh that declares a
   prerequisite still reads its prerequisite resources from the install and refuses them there when linked.
6. Repair: if a published copy fails verification (tamper, extra link, missing file), it is moved aside and rebuilt
   once in the same start. If a freshly made copy fails verification, the host records `<generation>.failed` beside it,
   removes the copy and fails the mesh with the cause; later starts of the same inputs fail at once without copying
   again. A changed package has a new generation; deleting the app's `mesh` folder retries.
7. Retirement: under the lock, other generations in `mesh\` are renamed aside and removed. A generation still in use
   by a running process cannot be renamed and stays for a later start.
8. Budget: when a copy is needed the verification limit grows by a fixed copy allowance (15 minutes); the processor's
   preparation allowance is unchanged; Stop, owner loss and the consumer watchdogs cancel it. Progress is
   `copiedBytes / totalBytes` with `step: "runtime"` in the existing page state while Verifying; it extends no
   deadline. Older consumers see the compatible Preparing text. Any failure clears the reported progress and step, so
   a Failed state never shows a partly filled bar.

Option A keeps the protection: executed bytes are single-link in a folder only this app writes, and are re-verified
before every launch. The linked install tree is only a byte source whose content is checked against `mesh.json`.
The copy lives in a same-user writable folder, which matches the documented model (Desktop installs are also
user-writable) and is not a new trust boundary.

## Logging

`fail`/`failLocked` record an internal cause next to the page reason. The host logs once per launch
`[mesh] Failed: <reason> (<cause>)`. The cause names the check and a package-relative file (for example
`Linked mesh runtime file (3 links): hand-mesh/assets/LICENSE`), never an absolute path or the credential; filesystem
errors are reduced to their error number. The copy path logs `[mesh] Install shares runtime files through hard links
(<cause>); using a private verified copy`, `[mesh] Private copy made: <generation>, <files> files, <bytes> bytes,
longest path <n>, <ms> ms`, `[mesh] Private copy reused: <generation>` and `[mesh] Private copy failed verification
(<cause>); rebuilding`.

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

## Known gaps

- A mesh that declares a prerequisite reads its prerequisite resources from the install, where links are refused.
- The copy lock is in the session namespace; the same user starting the same app in two sessions at once can race, but
  publication is one rename and every start re-verifies before launch.
- Retirement can remove another version's generation between its verification and its launch.
- Generations churn when two versions of one app alternate, and nothing removes the `mesh` folder on uninstall.
- Only inventoried files are copied, so a `cwd` folder holding no inventoried file is missing in the copy.
