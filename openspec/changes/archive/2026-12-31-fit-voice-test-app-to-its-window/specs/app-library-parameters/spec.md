## ADDED Requirements

### Requirement: A library names its settings tab

A component library MAY declare `componentLibrary.label`, a non-blank text of at most 160 characters. A consuming app's App card SHALL title the library's section and tab with it, and with the library app's name when it is absent. A blank label SHALL make the declaration invalid.

#### Scenario: Labelled library
- **WHEN** a library app named Voice Assistant declares the label Voice
- **THEN** its tab in a consuming app's App card reads Voice

#### Scenario: Unlabelled library
- **WHEN** a library declares no label
- **THEN** its tab reads the library app's name

### Requirement: Lines part library sub-headings

In a library's settings, a line SHALL part each sub-heading from the settings before it, and no line SHALL stand above the first sub-heading.

#### Scenario: Two sub-headings
- **WHEN** a library declares the sub-headings Understanding and Performance
- **THEN** a line stands between them and none above Understanding
