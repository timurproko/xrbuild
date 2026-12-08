## Why

A packaged hand mesh never starts when the package is installed by a deployment agent that hard-links every file
from a content-addressed store. The host's packaged-mesh verification accepts a runtime file only when it has exactly
one link (`native/host/src/packaged_mesh.cpp`, `hashFile`), so on such an install every mesh file is refused and the
mesh ends as "Packaged mesh runtime missing, unsafe or changed", although all files are present with correct hashes.
The background failure is also not written to `host.log`, so it looked like a delivery problem.

## What Changes

- When the packaged mesh runtime (the `hand-mesh/` inventory and `mesh-supervisor.exe`) is not single-link, the host
  makes a private copy into the runtime user's per-app LocalAppData folder (`<LocalAppData>\<app>\mesh\<generation>`,
  the generation being the SHA-256 of the exact `mesh.json` bytes, which pin every file hash and the supervisor
  hash). It verifies every copied file with the unchanged single-link hash check, runs the supervisor and processor
  from the copy, and reuses the verified copy on later starts. Ordinary single-link installs (Desktop) keep running in
  place with no copy.
- The single-link rule stays for every byte that is executed. A copy that fails verification later is rebuilt once.
- The copy has its own finite allowance and reports progress through the existing page mesh state (`progress`,
  `step: "runtime"`) while Verifying, so an app's loading bar fills during the first start.
- The host logs a background mesh failure to `host.log` as `[mesh] Failed: <reason>`, with the internal cause.
- A native test builds a hard-linked install tree and proves the private-copy path reaches Ready, reuses the copy and
  repairs a tampered copy.

Options considered (the maintainer decides; recommended: A now, B as a follow-up):

- **A. Private verified copy (this change).** Keeps the tamper rule unchanged for executed bytes. Cost: about 1.1 GB
  of disk per mesh generation and a one-time copy on first start.
- **B. Ship the mesh closure as one archive that the host unpacks into the same private folder.** Also cuts a
  package from about 8,000 to about 140 members. Public part: a mesh payload archive format, its hash in `mesh.json`,
  host unpacking into the A folder and the neutral station-format target. Private part (separate workspace task): the
  station packager and the mesh plugin's package build emit the archive instead of the tree. A is the host half of B.
- **C. Accept extra links that point into the agent's read-only store.** Not recommended: it trusts a path rule
  instead of the bytes, depends on the store's ACLs that the host cannot check, and weakens the rule for every
  package.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: packaged mesh verification runs from a private verified copy when the installed runtime is
  shared through hard links, and reports its failure to the host log.

## Impact

- `native/host/src/packaged_mesh.cpp`, `packaged_mesh.h`, `native/host/src/main.cpp` (data folder and log line).
- `native/packaged-mesh-tests/main.cpp` (hard-linked install fixture).
- `packages/control-panel/src/prerequisite-producer.ts`: re-pinned `REVIEWED_PREREQUISITE_PRODUCER`.
- `docs/hand-mesh-plugins.md`.
- A long-lived unmerged branch also edits `native/host` and the producer pin; a rebase will meet it there.
- Follow-up, private: the mesh plugin's relay applies the same single-link rule to its GPU runtime. With A it runs
  from the private copy and passes unchanged, as long as it resolves its runtime relative to its own launch folder;
  the private task confirms that and adds a hard-linked-install test, without relaxing its rule.
