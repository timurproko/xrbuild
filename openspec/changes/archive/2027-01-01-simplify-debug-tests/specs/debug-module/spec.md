## MODIFIED Requirements

### Requirement: Local diagnostic history and exact report references
Results SHALL present finalized runs by test with Jobs outcome colours and show one JSON report followed by the saved files. The report SHALL retain each accepted question and answer with private PC details removed. Each run SHALL offer one ZIP of its shareable files before the individual file actions. Raw private captures SHALL stay local and the Logs drawer SHALL show events only. Finished runs SHALL be deletable after confirmation.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture

#### Scenario: Outcome colours
- **WHEN** a run completed, failed, was interrupted, was stopped or is missing an observation
- **THEN** its edge and pill use the Jobs ok, err, err, neutral or warn colour with the words done, failed, interrupted, stopped or incomplete

#### Scenario: Open a finalized result
- **WHEN** a person expands a saved run
- **THEN** they can read its JSON report with its observations and copy its text
- **AND** the first file row is a ZIP named for the check and run date and time

#### Scenario: Copy one saved file
- **WHEN** a person chooses Copy file beside a finalized ZIP or individual file from the Windows panel computer
- **THEN** the panel resolves only that run's file by artifact ID and places the actual file on the Windows clipboard without changing the report text copy action
- **AND** if the request is remote or the write fails, the panel explains why, offers a download of the selected file and does not report clipboard success

#### Scenario: Share the complete run package
- **WHEN** a person copies or downloads a ZIP for a finalized run, including a run made before ZIP sharing
- **THEN** the archive contains its report, all saved check logs including earlier attempts, shareable observations and numeric hand timeline exports from that run, without including the ZIP itself
- **AND** each file also offered separately has the same shareable bytes as its ZIP member

#### Scenario: Keep private material local
- **WHEN** a check log is written or a saved artifact is prepared for sharing
- **THEN** private PC details, legacy private notes, private process transcripts and raw camera recordings do not enter the share
- **AND** the original files from older runs remain unchanged

#### Scenario: Delete a run
- **WHEN** a person confirms Delete on a finished run
- **THEN** that run's report, ZIP and local files are removed together, the Results count drops by one, and no other run changes
- **AND** cancelling the confirmation keeps the run, and a running run cannot be deleted

## ADDED Requirements

### Requirement: Concise Debug Tests presentation
Debug Tests SHALL show concise, human-readable running and error messages while retaining technical diagnostics in saved evidence. Settings SHALL use a shared name-and-value format.

#### Scenario: Package preparation fails
- **WHEN** package preparation reports a lockfile conflict or an unrecognized error
- **THEN** the dialog shows one short plain sentence and the saved log and report retain the diagnostic without private PC details

#### Scenario: A setting changes during a test
- **WHEN** a running test shows a setting change
- **THEN** the dialog shows its name and value without a description of the change operation

#### Scenario: Test rows and prerequisites
- **WHEN** Tests shows a checklist
- **THEN** its rows have the same rhythm as Prerequisites, with dividers that do not cross selected or hovered rows
- **AND** Prerequisites has even row heights and balanced outside spacing without redundant descriptions

#### Scenario: Enter or return to Tests
- **WHEN** Tests opens or is restored
- **THEN** its selected case is fully visible with its group open
- **AND** ordinary state refreshes do not move the list while the person scrolls

#### Scenario: Accepted answers survive navigation
- **WHEN** a person answers a test question and then presses Next or Stop
- **THEN** the finalized JSON includes the accepted question and answer
- **AND** a new run does not write observations.txt, while existing observation files remain available

#### Scenario: Read a saved result
- **WHEN** a person opens a finalized result
- **THEN** one scrollable JSON block with a text-copy action appears before the saved files
- **AND** questions and answers are not repeated in separate step rows
