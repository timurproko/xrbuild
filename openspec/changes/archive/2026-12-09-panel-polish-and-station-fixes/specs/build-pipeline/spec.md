## ADDED Requirements

### Requirement: A marker in a file name says how to clear it

When package or source verification finds the build-tool marker in a shipped file's name, the finding SHALL say that the marker is in the file name and that the file is to be renamed, or removed when it is a leftover of an earlier build. A marker found only inside a file SHALL keep the plain finding.

#### Scenario: Leftover plugin library
- **WHEN** a plugin folder still holds a library whose name carries the marker from before a rename
- **THEN** the build fails naming that file and saying to rename it or remove it as a leftover

#### Scenario: Marker inside a file
- **WHEN** a correctly named file contains the marker in its bytes
- **THEN** the build fails with the build-tool marker finding and does not blame the file name
