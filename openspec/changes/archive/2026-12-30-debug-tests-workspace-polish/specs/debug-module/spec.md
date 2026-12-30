## MODIFIED Requirements

### Requirement: Focused diagnostic checks in Debug
Debug SHALL offer Overlay and Tests modes, listing Overlay first and opening on Overlay when none was chosen. Tests SHALL provide a searchable Cases list with folding groups, a Run card with platform then app selection, plain prerequisites, independent step selection and header Start and Stop controls worded as in Apps. A running check SHALL display its current instruction and large observation controls until stopped or finished, without a live log, in a dialog that leaves the page usable.

#### Scenario: Built browser app under test
- **WHEN** a Debug Test opens a built app on Browser
- **THEN** the owning launch prepares its build and the opened document serves that prepared entry without starting a second build
- **AND** an unrelated preview still observes the normal build and capture controls

#### Scenario: Narrow test catalog
- **WHEN** a person opens Tests in a 390px-wide window
- **THEN** the catalog stacks above setup and the selectable parts without requiring horizontal scrolling
- **AND** the detail cards use 12px padding, the catalog uses 12px at its sides and bottom with its heading row on its top edge, and the scrolling catalog list is at most 138px tall

#### Scenario: A wearer observation
- **WHEN** a running part needs an answer
- **THEN** the dialog shows the active part, progress and an actionable question while the state remains Running

#### Scenario: Incompatible platform
- **WHEN** the selected test cannot start because something the person must do or have is missing
- **THEN** Prerequisites explains it as a warning notice and Start cannot start the test

#### Scenario: Debug opens with nothing chosen
- **WHEN** a person opens Debug with no mode remembered for the browser tab, no `#test` link and no running test
- **THEN** the workspace dropdown shows Overlay, and its list shows Overlay then Tests
- **AND** the dropdown is the compact select the Screenshots filter uses, centred with the header's run control

#### Scenario: Cases header
- **WHEN** a person opens Tests at any width, with search closed or open
- **THEN** the catalog's header reads Cases with its count and has the Apps sidebar header's height, top edge and full-width line
- **AND** opening search moves neither the header nor the list, and a search with no match reads No matching cases.

#### Scenario: Run card
- **WHEN** a person opens Tests
- **THEN** the first card is titled Run in the header Prerequisites uses, and holds Platform, with the Apps headset status beside Headset, then App

#### Scenario: Fold a test group
- **WHEN** a person clicks a group header, or presses Enter or Space on it
- **THEN** its tests fold or unfold, the selected test stays selected, and the fold is remembered after a reload
- **AND** the header's chevron lines up with the step counts at the right of the rows

#### Scenario: Platform follows the selected test
- **WHEN** a person selects a test that runs on one platform
- **THEN** that platform is selected and every Platform button is disabled, with the selection still shown
- **AND** selecting a cross-platform test enables only its platforms and restores the person's last choice among them

#### Scenario: Run control wording
- **WHEN** a person points at the Tests run button
- **THEN** its tooltip and name read Start, or Stop while a test runs, and a blocked Start shows the reason as its tooltip

#### Scenario: Header between runs
- **WHEN** a test stops, fails or completes
- **THEN** the header reads Ready, the outcome shows in Results, and no Pause appeared while the test ran
- **AND** the test's dialog had left the page undimmed and usable, opening below the header

#### Scenario: Move the test dialog
- **WHEN** a person drags the running test's dialog by its header and the next step or question appears
- **THEN** the dialog stays where it was dropped, the header's Stop and capture stay visible and usable, and the dialog's answers stay reachable by keyboard
- **AND** a smaller window moves the dialog back inside it, while a confirmation such as deleting a result still dims the page

#### Scenario: App icons in the App list
- **WHEN** a person opens the Tests App dropdown
- **THEN** each app shows the icon it shows in Apps, and an app whose icon cannot load shows the shared fallback icon

### Requirement: Local diagnostic history and exact report references
The Results tab SHALL list finalized runs by test as Jobs items coloured by the run's real outcome. A run SHALL open into where it ended and why, each step with its result and answers, the report in the Jobs output box with copy, and its files with reveal and reference copy. Raw captures SHALL remain local; the Logs drawer SHALL show events only. A finished run SHALL be deletable after confirmation.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture

#### Scenario: Outcome colours
- **WHEN** a run completed, failed, was interrupted, was stopped or is missing an observation
- **THEN** its edge and pill use the Jobs ok, err, err, neutral or warn colour with the words done, failed, interrupted, stopped or incomplete

#### Scenario: Delete a run
- **WHEN** a person confirms Delete on a finished run
- **THEN** that run's saved report and local files are removed together, the Results count drops by one, and no other run changes
- **AND** cancelling the confirmation keeps the run, and a running run cannot be deleted
