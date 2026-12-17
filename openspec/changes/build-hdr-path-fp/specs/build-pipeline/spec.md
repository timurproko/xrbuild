# Build pipeline delta

## MODIFIED Requirements

### Requirement: Leak gate

The build SHALL fail for an undeclared or changed file, any absolute author-machine path, or a non-app build-tool marker in a name, text, source map or binary string. The host image and plugin DLLs SHALL have no branding exception: Build SHALL apply the same marker rule to them as source export. Blocking findings SHALL name the staged path and reason and leave output unchanged.

#### Scenario: Author path in app output
- **WHEN** a staged app file contains an absolute author-machine path, with or without app branding
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Compressed pixels resemble a UNC share
- **WHEN** binary data contains ambiguous share-only UNC-shaped bytes without a string or token boundary
- **THEN** those bytes alone do not block Build or Source export, regardless of the file extension

#### Scenario: Author path stored in a binary string
- **WHEN** the same file contains a delimited absolute author path, or a recognized UNC path below its share
- **THEN** the same author-path check blocks delivery without an image-format exemption
- **AND** exact supplier review occurrences and protected-author root checks remain unchanged

#### Scenario: Marker outside app output
- **WHEN** a staged non-app file contains a build-tool marker
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker in the host image
- **WHEN** the staged host executable contains any build-tool marker, including a former compatibility name
- **THEN** the build fails and names the host file

#### Scenario: Deprecated plugin DLL name
- **WHEN** a package stages a plugin DLL named `xrb_*.dll` or exporting an `xrb_*` entry point
- **THEN** the build fails, names that DLL, and leaves the output folder unchanged
