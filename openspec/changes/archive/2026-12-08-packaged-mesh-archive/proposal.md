## Why

A package that carries a hand mesh ships its mesh runtime as about 8,000 loose files. A device-management service
imports such a package for about 30 minutes, its upload page stalls and the version cannot be deleted meanwhile; the
same app without a mesh (about 140 files) uploads normally. The host already runs a hard-linked install from a private
verified copy (`packaged-mesh-private-copy`); this change lets the mesh runtime travel as one file that the host unpacks
into that same copy.

## What Changes

- New packaged form of the mesh runtime: one reproducible stored (uncompressed) classic ZIP,
  `hand-mesh/runtime.zip`, next to `hand-mesh/mesh.json`, which records its SHA-256, size and format in a new
  `archive` block. `mesh.json` keeps its full `files` inventory (path and SHA-256 of every runtime file).
- Host: when `mesh.json` names an archive, the host never runs from the install. Under the existing per-user lock it
  checks free disk space, streams the archive once (checking its SHA-256, its strict layout and every member's CRC and
  SHA-256 against `files`), writes the members into a work folder in the existing private copy location
  (`<LocalAppData>\<app>\mesh\<generation>`), publishes it by rename and then runs the unchanged single-link
  verification of the copy against `files` before it starts the supervisor. Later starts reuse the verified copy
  without reading the archive. Unpack and verification fill the existing page loading bar (`step: "runtime"`).
- Build: a packager target opts in with `meshArchive: { version: 1 }`. Core then stages the archive and the manifest
  instead of the loose tree, and the package gates (inventory, build-tool name leak gate, vendor path reviews) read
  every archive member as the file it replaces. Targets without the flag keep loose files, and the host keeps
  running loose-file packages (single-link in place, hard-linked through the private copy) as today.
- Documentation of the packager contract so private station and desktop packagers can adopt it in a separate change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: a packaged mesh runtime may arrive as one verified archive that the host unpacks into the
  private verified copy.
- `build-pipeline`: a packager target can opt in to the archived mesh runtime; the gates still check every member.

## Impact

- `native/host/src/packaged_mesh.cpp`, `packaged_mesh.h` (archive reader, unpack into the private copy, disk check).
- `native/packaged-mesh-tests/` (archive fixtures, including one written by the TypeScript writer).
- `packages/control-panel/src/zip-writer.ts` (reproducible stored mode), `hand-mesh-package.ts`,
  `package-staging.ts`, `build-pipeline.ts`, `packagers.ts`, `delivery-gates.ts` and their tests.
- `packages/control-panel/src/prerequisite-producer.ts`: re-pinned `REVIEWED_PREREQUISITE_PRODUCER`.
- `docs/hand-mesh-plugins.md`, `docs/packager-setup.md`.
- Follow-up, private and separate: the station and desktop packagers declare the flag and pass the new files through.
