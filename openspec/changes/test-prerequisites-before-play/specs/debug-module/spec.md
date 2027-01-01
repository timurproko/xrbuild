## MODIFIED Requirements

### Requirement: The Debug Test window holds only the test

A running Debug Test's window SHALL show only the test: its first page SHALL be what the person does, with its own steps, questions and progress. It SHALL NOT build, copy, transfer, install or verify a test app, install, update or repair a tool, or ask for a license or terms.

#### Scenario: A test that needed installs runs
- **WHEN** a person presses Play on the Embedded Headset package test with every item ready
- **THEN** its window shows the test's own step and substep dots, with no install, license, setup or build page, and its title is the first step's name

#### Scenario: An item goes missing after Play
- **WHEN** an item was ready at Play and is no longer ready when the run uses it or when the run fails
- **THEN** the run ends with "… is no longer ready. See Prerequisites." and the item shows under Prerequisites

#### Scenario: A new Debug Test
- **WHEN** any test's window text asks for an install, an update, a license or terms
- **THEN** the control panel's tests fail and name the text

## ADDED Requirements

### Requirement: Debug Test preparation is a Prerequisites row before Play

Everything a Debug Test builds, copies, transfers, installs, exports or verifies SHALL be a Prerequisites row with its own button, made ready before Play. One press SHALL do that row and every missing row before it, in order, with the panel's progress and a failure reason on the row. A row SHALL be ready only for the exact app, sources, settings and Quest the test uses, and a ready one SHALL be reused.

#### Scenario: The embedded package test
- **WHEN** a person selects Embedded Headset package with Headset setup ready and nothing built
- **THEN** Prerequisites shows Test app package with Build, Test app on the Quest needing it first, and last Exactly one Quest connected over USB
- **AND** Build builds the package and, with the Quest connected, installs it, and Play stays disabled until both read Ready

#### Scenario: A second run
- **WHEN** a person runs the same test again with the same app, sources, settings and Quest
- **THEN** every preparation row reads Ready and nothing is built, copied or installed again

#### Scenario: Something changed
- **WHEN** the app's sources, UI Kit, its saved Headset settings or XR Build changed, or another Quest is connected
- **THEN** the affected row reads missing with the reason and its button, and Play is disabled until it is ready

#### Scenario: A step over Wi-Fi
- **WHEN** a person selects a headset step that runs over Wi-Fi
- **THEN** Prerequisites shows Wi-Fi to the Quest with Set up before the Quest row, and a step over Wi-Fi alone ends on Quest connected over Wi-Fi without needing the cable

#### Scenario: A check prepares after Play
- **WHEN** a check source other than the preparation module asks the panel for a copy or a package, or installs or removes an app on the Quest
- **THEN** the control panel's tests fail and name the file and line

### Requirement: Prerequisites lists only rows with a state

Prerequisites SHALL list only what must be done or true before Play, each row with a state the panel reads. What the person does during a test, such as wearing the headset, SHALL be asked by the test when it is time and SHALL NOT be a row. The shared code SHALL accept no row without a state.

#### Scenario: A headset test
- **WHEN** a person selects a headset test
- **THEN** the last row is the connected Quest, with nothing under it

#### Scenario: A row without a state
- **WHEN** a test's rows include one with no state
- **THEN** the control panel's tests fail and name the test, platform and step

### Requirement: The folded Prerequisites header shows one true count

The folded Prerequisites header SHALL take each badge's word and colour from its row and count only rows that read Ready, Connected or Free. It SHALL show a count only once every row is read, drawing until then the last result for the same test, platform, app and steps, or Refreshing when none is known, with the rows' names. A remembered result SHALL NOT let Play start before the new read. The panel SHALL read the rows at once.

#### Scenario: An asleep Quest
- **WHEN** every other row reads Ready and the Quest reads Asleep
- **THEN** the header shows one fewer than all Ready and an Asleep badge in the row's colour

#### Scenario: A slow read
- **WHEN** a page loads with nothing known and one row's read takes longer than the others
- **THEN** the header reads Refreshing, then the one true count, and never a count of the rows read so far

#### Scenario: A reload
- **WHEN** the page loads again for a selection read before
- **THEN** the header shows the last count at once, Play waits for the new read, and the header changes only if the result did
