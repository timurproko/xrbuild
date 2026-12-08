## Context

`PackagedMesh` (native/host/src/packaged_mesh.cpp) reads `hand-mesh/mesh.json`, verifies every file in its `files`
inventory and `mesh-supervisor.exe` with `hashFile` (one link, no reparse point, exact SHA-256, no unexpected file)
and launches the supervisor. Since `packaged-mesh-private-copy`, an install whose only refusal is the link count is
copied into `<dataDir>\mesh\<generation>` (`dataDir` = `logx::dataDir()`, the runtime user's LocalAppData child named
after the exe; `generation` = first 16 hex of SHA-256 of the exact `mesh.json` bytes) under a per-user named mutex,
with extended-length paths, a MAX_PATH check of the published copy, a `<generation>.failed` marker, retirement of
other generations, a 15-minute copy allowance and copy progress on the page's loading bar.

The remaining problem is upload: a station package lists every mesh file as its own member (8,087 members for a
1.86 GB package). The device-management service imports that for about 30 minutes; the same app without a mesh
(139 members) imports normally.

## Goals / Non-goals

- Goal: the mesh runtime travels as one archive file plus its digest; the host turns it into the existing private
  verified copy at first run and runs exactly as it does today from a copy.
- Goal: loose-file packages keep working unchanged, so packagers move independently.
- Non-goal: compression inside the archive, a new host dependency, changing what the processor sees, the GPU relay
  runtime, or the private packagers themselves (they follow in a separate change).

## Decision 1: archive format, stored classic ZIP (`zip-stored-v1`)

`hand-mesh/runtime.zip` is a classic ZIP (no ZIP64), written by core's existing ZIP writer in a new stored mode:

- every member uses method 0 (stored), general-purpose flags exactly `0x0800` (UTF-8 names, no data descriptor, no
  encryption), version 20, no extra fields, no comments, no directory entries, external attributes 0, DOS time and
  date fixed to 1980-01-01 00:00;
- members are exactly the `files` inventory names (forward slashes), sorted by UTF-8 bytes, each local header
  immediately followed by its data, members contiguous from offset 0, then the central directory, then the end
  record with no comment and nothing after it;
- limits: at most 32,768 members (the existing inventory limit), archive below 4 GiB (classic limit; the field
  runtime is about 1.08 GB raw). A bigger runtime refuses at Build with a clear message.

Why: the host can read it with about 150 lines over plain `ReadFile`, CRC-32 and the BCrypt SHA-256 it already uses,
with no zlib, no Windows shell or .NET archive API and no new library, which keeps `/GR-` `/WX` and the reviewed host
producer small. Stored data means the member bytes appear verbatim, so the package gates can scan them exactly as
loose files. It is reproducible: the same inventory gives the same bytes, regardless of file times or directory order,
so the digest is stable across builds. It is still a standard ZIP that any tool can list. Compression is not lost:
the station package container deflates the archive like any other member, so upload and transfer size stay about
the same as today. Rejected: deflate (needs an inflater in the host), tar (no index; long names need pax extensions),
a custom format (no standard tooling).

## Decision 2: where the digest lives

`mesh.json` gains an optional block:

```json
"archive": { "format": "zip-stored-v1", "file": "runtime.zip", "sha256": "<64 hex>", "size": 1080000000 }
```

`file` is fixed to `runtime.zip` in this version. `files` and `supervisorSha256` stay as they are: `files` is the
integrity inventory that the unpacked copy is verified against. `mesh.json` itself is listed with its SHA-256 in the
package's staged inventory (and so in a packager's own install inventory), and its bytes are the generation key, so
the archive digest, every file hash and the supervisor hash are all pinned by one hash. A host older than this change
reading an archive manifest fails safely as "missing" (it looks for loose files); packages always ship their own host.

## Decision 3: host behaviour

1. `manifestMetadata` validates the `archive` block when present (format, file name, 64-hex digest, size bound).
2. Archive mode never verifies or runs from the install. The install's `hand-mesh/` must hold exactly `mesh.json` and
   `runtime.zip`; anything else is an unexpected file. The archive may have any link count: it is only a byte source,
   read and hashed in full.
3. Under the existing lock, `privateCopy` handles both sources. Reuse is unchanged: a generation whose `mesh.json`
   equals the install's bytes and passes full verification is used without reading the archive.
4. Before unpacking, the host checks `GetDiskFreeSpaceExW` on the copy volume against the sum of member sizes plus
   256 MiB, and the MAX_PATH bound of the published copy; either refusal copies nothing.
5. Unpack is one sequential pass: read the end record and central directory, check the layout rules above and that
   the member set equals `files` exactly (no missing, extra, duplicate, case-duplicate or unsafe names), then stream
   the file from offset 0 to the end, hashing the whole file (archive digest) and each member (CRC-32 against the
   directory and SHA-256 against `files`) while writing each member as a new file in a `.work-` folder. The supervisor
   is copied from the install as today. A digest, CRC, size or hash mismatch removes the work folder before publication.
6. `mesh.json` is written last, the work folder is renamed to the generation, and the unchanged single-link
   verification of the copy against `files` runs before launch, as for a copied install.
7. Progress: `step: "runtime"`; unpack fills 0 to 0.5 by bytes, verification of the copy 0.5 to 1. A reused copy
   reports its verification 0 to 1. Failure clears progress, as today.
8. Budget: archive mode always adds the existing 15-minute copy allowance to the 5-minute verification allowance.

Logging adds `[mesh] Unpacking runtime archive: <generation>, <files> files, <bytes> bytes` and
`[mesh] Private copy made: ... from archive`, and causes such as `Mesh archive changed`, `Mesh archive malformed:
<rule>` or `Not enough disk space for the mesh runtime: need <n> MB, free <m> MB`, without absolute paths.

## Decision 4: Build and the packager contract

A packager target opts in by declaring `meshArchive: { version: 1 }` on its target object (exactly that key; another
version refuses with update guidance). It must also use the built-tree contract (`needs: { built: true }`) and have a
final-artifact adapter, which every Hand target already needs. When the package carries a mesh, core then stages:

- `runtime/hand-mesh/mesh.json` with the `archive` block,
- `runtime/hand-mesh/runtime.zip`,
- `runtime/mesh-supervisor.exe` (unchanged),

and no other `runtime/hand-mesh/` file. The verify gate treats the stored members as the files they replace
(`runtime/hand-mesh/<file>` with the manifest hash), so the inventory check, the name leak gate and vendor path
reviews cover the same bytes as before. The staged inventory lists the archive with its own SHA-256.

What an opted-in packager must do (the private station and desktop packagers follow this in a separate change):

1. Declare `meshArchive: { version: 1 }`.
2. Copy `runtime/hand-mesh/mesh.json`, `runtime/hand-mesh/runtime.zip` and `runtime/mesh-supervisor.exe` from the
   built tree to the same relative places under the installed host root, byte for byte, like any inventoried file:
   never unpack, rename or re-encode the archive and never add files to `hand-mesh/`. Compressing the whole package
   container (for example deflate in the upload ZIP) is fine.
3. List these files in its own install inventory and artifact adapter like every other member; nothing mesh-specific.
4. Expect the first start on each device to unpack into `<LocalAppData>\<exe name>\mesh\<generation>` and the app's
   loading bar to show it. Nothing runs at install time.

A target without the flag gets loose files exactly as today. Desktop installs are plain copies and run loose files in
place without any copy, so a desktop packager gains fewer package members by opting in but pays the first-run unpack
and the disk of the copy; a station packager whose agent hard-links files already pays both today.

## Disk and time for a 1 GB runtime

Field numbers: about 1.08 GB raw in 8,319 files, plus the supervisor.

- Package: one member of about 1.08 GB instead of 8,319 (container members about 140); the upload container deflates
  it, so upload size stays about the same.
- Device: the installed archive (about 1.08 GB; once, even when the agent links it from its store) plus one copy
  (about 1.08 GB), so about 2.2 GB, the same as a hard-linked loose install with its private copy today. Retirement
  keeps one generation; the host needs the copy size plus 256 MiB free before it starts.
- Build machine: the stage holds the archive instead of the loose tree; the archive is written from the verified
  closure, so peak staging disk rises by about one runtime size while it is written.
- First start: one sequential read and SHA-256 of 1.08 GB, 8,319 file creations and one verification pass of the copy.
  The last full verification measured 107.9 s for 1.23 GB in 22,688 files with antivirus; the expected first start is
  about 2 to 5 minutes, within the 20-minute bound (5 + 15). Later starts verify the copy only, as today. The
  implementation reports a measured synthetic run (about 1 GB in 8,000 files) in the pull request.

## Failure and recovery

- Archive digest, layout, CRC or member hash wrong, member set different from `files`, or an extra install file:
  the mesh fails with the existing page reason and a logged cause; no generation is published. No `.failed` marker is
  written, because the source bytes are at fault and a repaired reinstall with the same manifest must work; each start
  retries.
- Disk full or path too long: refused before writing; the next start retries (disk) or refuses again (path).
- Stop, page retirement, watchdog or allowance during unpack: the work folder is removed (or on a later start) and
  nothing is published; the next start unpacks again.
- Crash during unpack: only a `.work-` folder remains, removed on a later start. Publication is one rename.
- A published copy that later fails verification is rebuilt once from the archive; a fresh copy that fails
  verification records `<generation>.failed` as today, and deleting the app's `mesh` folder or a new package retries.
- The skeleton fallback stays in every failure; the rest of the app runs.

## Testing without a real agent

- Native `packaged-mesh-tests`: a fixture writes a stored archive and links `runtime.zip`, `mesh.json` and the
  supervisor into a separate store folder with hard links, as an agent does. It must reach Ready from the unpacked copy
  with single-link files, reuse the copy without opening the archive, repair a tampered copy from the archive, and
  refuse (with no published generation) a changed digest, a flipped member byte, a CRC mismatch, a deflated member, a
  ZIP64 or encrypted entry, a missing, extra, duplicate or unsafe member name, trailing bytes, an extra install file,
  too little free disk (test hook) and a cancelled unpack. Loose single-link and hard-linked installs still pass.
- Cross-language fixture: a small archive written by the TypeScript writer is checked in under the native tests; a
  TypeScript test proves the writer reproduces it byte for byte, and the native test unpacks it.
- TypeScript: the stored writer is reproducible (different mtimes and creation order give identical bytes) and
  refuses over-limit input; staging with a fake opted-in target gives exactly the archive files and manifest block;
  without the flag the loose tree is unchanged; an unknown flag version refuses; a build-tool name planted in a mesh
  member is still refused by the leak gate.
- Release build: `app-host` (the shipped exe, `/GR-` `/WX`) and `packaged-mesh-tests` built in Release, not only the
  test target. The producer pin test passes after re-pinning.

## Risks

- A second hash pass of the copy on first start costs time; it keeps one verification rule for every executed byte.
- The 4 GiB classic limit; a larger runtime needs a ZIP64 extension later (Build refuses today).
- The `.zip` name invites hand inspection; changes to it fail the digest, as intended.
- Known gaps from the private copy remain: prerequisite resources are read from the install, and nothing removes
  the `mesh` folder on uninstall.
