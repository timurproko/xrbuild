## MODIFIED Requirements

### Requirement: Local diagnostic history and exact report references
The Results tab SHALL list finalized runs by test as Jobs items coloured by outcome. Expanded results SHALL show only the report text and saved report and check-log rows, with copy and reveal actions. The report SHALL convey the recorded step outcomes, reasons and answers. The report SHALL carry its exact paired-reader reference. Raw captures SHALL remain local; the Logs drawer SHALL show events only. A finished run SHALL be deletable after confirmation.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture

#### Scenario: Outcome colours
- **WHEN** a run completed, failed, was interrupted, was stopped or is missing an observation
- **THEN** its edge and pill use the Jobs ok, err, err, neutral or warn colour with the words done, failed, interrupted, stopped or incomplete

#### Scenario: Copy one saved file
- **WHEN** a person chooses Copy file beside a finalized report or test log from the Windows panel computer
- **THEN** the panel resolves only that run's file by artifact ID and places the actual file on the Windows clipboard without changing the report text copy action
- **AND** if the request is remote or the write is unavailable or fails, the panel explains why, offers a download of the selected file and does not report clipboard success

#### Scenario: Read a partly run result
- **WHEN** a person opens a finalized run whose selected steps include a stop, failure or steps that did not run
- **THEN** the report text names the affected steps and the recorded reason when available, without duplicating them in rows above the report
- **AND** the header keeps the outcome badge and duration, and the report and test log have aligned right-hand copy and reveal icons without file badges

#### Scenario: Write a shareable check log
- **WHEN** the panel writes a check log for sharing from Results
- **THEN** the log includes useful check results and leaves out private material such as computer and account names, full local paths, private free text and unfiltered host output
- **AND** raw captures do not become shareable artifacts

#### Scenario: Delete a run
- **WHEN** a person confirms Delete on a finished run
- **THEN** that run's saved report and local files are removed together, the Results count drops by one, and no other run changes
- **AND** cancelling the confirmation keeps the run, and a running run cannot be deleted

## ADDED Requirements

### Requirement: Debug Tests prerequisite checklist
Debug Tests Prerequisites SHALL present actionable setup and data-impact notes as checklist rows, without a footer description. Its shared compact setup rows SHALL have equal heights, center their text and status, and leave equal gaps above and below the list.

#### Scenario: Checklist contents
- **WHEN** a person selects a test
- **THEN** Prerequisites tells them what they need to do or know before running it in checklist rows and does not repeat preparation below the list

#### Scenario: Stable prerequisite status
- **WHEN** a checklist status appears, changes or disappears
- **THEN** no row moves or changes height and the top and bottom gaps stay equal

### Requirement: Running Debug Test dialog alignment
The running test dialog SHALL align its selected step text to the left and its status, preparation statuses and Stop test button to one right edge. Preparation rows SHALL use the same compact setup row style as Prerequisites. Dialog messages SHALL use one short plain sentence; diagnostic details SHALL remain in the saved report and log except for private PC details.

#### Scenario: Dialog status fits the shared row
- **WHEN** the dialog shows Running, Waiting, Done or Failed, including with a long selected step name in a narrow dialog
- **THEN** the selected step text remains readable on the left and the status stays aligned with the preparation statuses and Stop test action on the right

#### Scenario: An error during preparation
- **WHEN** a package build is refused because the workspace dependencies need rebuilding
- **THEN** the dialog tells the person to choose Rebuild without displaying the operation, route, status code or internal error text
- **AND** if the error is unrecognized, the dialog uses one short sentence directing the person to the log
