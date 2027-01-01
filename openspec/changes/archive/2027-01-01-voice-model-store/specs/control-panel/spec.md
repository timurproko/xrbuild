## MODIFIED Requirements

### Requirement: Build folder names are not author fingerprints
The package check SHALL NOT use a build-configuration, output or package input folder name (such as Release, Debug, x64, dist, input or inputs) alone as an author fingerprint. It SHALL still check the full protected root, its trailing pair when it has at least two folders, and the nearest distinctive folder. A root consisting of one generic folder SHALL be matched only by its full spelling.

#### Scenario: Supplier library names its own Release folder
- **WHEN** a reviewed supplier library contains its own build path ending in Release and the host output folder also ends in Release
- **THEN** the package check accepts the reviewed library, and still refuses a path under the host output folder

#### Scenario: Package input folder names are generic
- **WHEN** a supplier file contains ordinary text naming input or inputs and a protected package staging root ends in either name
- **THEN** that generic name alone does not block the file
- **AND** the full root, its trailing folder pair and its nearest distinctive ancestor still block an author path

#### Scenario: One generic folder at a filesystem root
- **WHEN** a protected root consists of a filesystem root and a single generic folder
- **THEN** only the full protected root spelling is used as its fingerprint
