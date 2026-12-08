## ADDED Requirements

### Requirement: Archived packaged mesh unpacks into the private verified copy

When `mesh.json` names a runtime archive, the host SHALL never run from the install. It SHALL check the archive's SHA-256, strict stored layout and every member against the manifest inventory while unpacking it into the per-user generation folder, publish by rename, verify the copy with the unchanged single-link and SHA-256 checks and run only from the copy.

#### Scenario: Archive install shared through hard links
- **WHEN** the install holds `mesh.json`, a matching `runtime.zip` and the supervisor, each hard-linked into an agent store
- **THEN** the host unpacks the archive once, verifies every copied file as single-link and reaches Ready from the copy

#### Scenario: Later start reuses the copy
- **WHEN** a later start finds a verified generation for the same manifest bytes
- **THEN** the host runs it without reading the archive

#### Scenario: Archive changed or malformed
- **WHEN** the archive digest, a member's CRC or SHA-256, the member set or the stored layout does not match the manifest, or the install has an extra file
- **THEN** mesh fails with a skeleton-only reason and a logged cause, and no generation is published

#### Scenario: Not enough disk space
- **WHEN** the copy volume has less free space than the runtime to unpack or copy plus a fixed margin, for an archive or a hard-linked loose install
- **THEN** the host writes nothing, fails the mesh with a disk-space cause and retries on the next start

#### Scenario: Prerequisite of an archived runtime
- **WHEN** an archived mesh declares a prerequisite
- **THEN** its prerequisite store reads the runtime files only from the copy a mesh run verified, waiting cancellably until then, and fails with `integrity` only when a still-current run cannot verify the copy

#### Scenario: Stopped run leaves the prerequisite waiting
- **WHEN** a mesh run is stopped or retired, for example by a page reload, before its copy is verified
- **THEN** the prerequisite store keeps waiting, and the next run's verified copy lets its check and the mesh's prerequisite snapshot complete

#### Scenario: Runtime file named like the archive
- **WHEN** an archived runtime's inventory has a file named `runtime.zip` or `mesh.json` in any case
- **THEN** Build refuses to write the archive, the package gate refuses the member and the host refuses the manifest

#### Scenario: Unpack cancelled
- **WHEN** Stop, page retirement, a watchdog or the allowance ends the unpack
- **THEN** no generation is published, no processor starts and the next start unpacks again

#### Scenario: Unpack progress
- **WHEN** the host unpacks and then verifies the copy
- **THEN** the page mesh state reports increasing progress with step `runtime`, and a failure clears it

#### Scenario: Loose-file package
- **WHEN** `mesh.json` names no archive
- **THEN** the host verifies and runs the loose runtime in place, or through the private copy when it is hard-linked, as before
