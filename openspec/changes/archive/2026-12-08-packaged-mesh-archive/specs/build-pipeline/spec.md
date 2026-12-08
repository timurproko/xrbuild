## ADDED Requirements

### Requirement: Packager targets opt in to an archived mesh runtime

A packager target that declares `meshArchive: { version: 1 }` SHALL receive the mesh runtime as one reproducible stored archive `runtime/hand-mesh/runtime.zip` and a manifest recording its SHA-256, instead of the loose tree. Other targets SHALL keep loose files. The package gates SHALL check every archive member as the file it replaces.

#### Scenario: Opted-in target
- **WHEN** a package with a mesh is built for a target that declares `meshArchive` version 1
- **THEN** the built tree holds the manifest with the archive block, the archive and the supervisor, and no other mesh runtime file

#### Scenario: Target without the flag
- **WHEN** the target does not declare `meshArchive`
- **THEN** the built tree holds the loose mesh runtime exactly as before

#### Scenario: Unknown contract version
- **WHEN** a target declares `meshArchive` with another version or extra keys
- **THEN** Build refuses with update guidance before staging

#### Scenario: Reproducible archive
- **WHEN** the same mesh closure is staged twice with different file times or directory order
- **THEN** both archives are byte-identical and have the same SHA-256

#### Scenario: Gates see archive members
- **WHEN** an archive member contains a reserved build-tool name or an unreviewed vendor path
- **THEN** the verify gate refuses it as it refuses the same loose file
