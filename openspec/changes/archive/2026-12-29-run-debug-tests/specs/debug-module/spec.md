## ADDED Requirements

### Requirement: Focused diagnostic checks in Debug
Debug SHALL offer Test and Overlay modes. Test SHALL provide a searchable catalog, platform then app selection, applicable prerequisites, independent step selection and header Play and Stop controls. A running check SHALL display its current instruction and large observation controls until stopped or finished, without a live log in the dialog.

#### Scenario: Built browser app under test
- **WHEN** a Debug Test opens a built app on Browser
- **THEN** the owning launch prepares its build and the opened document serves that prepared entry without starting a second build
- **AND** an unrelated preview still observes the normal build and capture controls

#### Scenario: Narrow test catalog
- **WHEN** a person opens Test in a 390px-wide window
- **THEN** the catalog stacks above setup and the selectable parts without requiring horizontal scrolling
- **AND** the catalog and detail cards use 12px padding and the scrolling catalog list is at most 138px tall

#### Scenario: A wearer observation
- **WHEN** a running part needs an answer
- **THEN** the dialog shows the active part, progress and an actionable question while the state remains Running

#### Scenario: Incompatible platform
- **WHEN** the selected platform cannot run the check
- **THEN** Prerequisites explains the needed change and Play cannot start it

### Requirement: Local diagnostic history and exact report references
History SHALL list finalized runs by test with expandable files, exact file reveal, full text copy and authorized references for sanitized reports only. Raw captures SHALL remain local; the existing Logs drawer SHALL show events only.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture
