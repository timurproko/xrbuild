## MODIFIED Requirements

### Requirement: Local diagnostic history and exact report references
Results SHALL present finalized runs by test with Jobs outcome colours and show one JSON report followed by the run's ZIP. The report SHALL retain each accepted question and answer with private PC details removed. Each run SHALL keep its files in one folder named for its test and run, and offer one ZIP of its shareable files as its only file row. Raw private captures SHALL stay local and the Logs drawer SHALL show events only. Finished runs SHALL be deletable after confirmation.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture

#### Scenario: Outcome colours
- **WHEN** a run completed, failed, was interrupted, was stopped or is missing an observation
- **THEN** its edge and pill use the Jobs ok, err, err, neutral or warn colour with the words done, failed, interrupted, stopped or incomplete

#### Scenario: Open a finalized result
- **WHEN** a person expands a saved run
- **THEN** they can read its JSON report with its observations and copy its text
- **AND** the only file row is a ZIP named for the check and run date and time, with Copy file and Show in Explorer

#### Scenario: Copy one saved file
- **WHEN** a person chooses Copy file beside a finalized run's ZIP, or the Copy button left of Delete on its closed row, from the Windows panel computer
- **THEN** the panel resolves only that run's file by artifact ID and places the actual file on the Windows clipboard without changing the report text copy action
- **AND** if the request is remote or the write fails, the panel explains why, offers a download of the selected file and does not report clipboard success

#### Scenario: Share the complete run package
- **WHEN** a person copies or downloads a ZIP for a finalized run, including a run made before ZIP sharing
- **THEN** the archive contains its report, all saved check logs including earlier attempts, shareable observations and numeric hand timeline exports from that run, without including the ZIP itself
- **AND** each member has the same shareable bytes as the saved file it copies

#### Scenario: A run without a ZIP
- **WHEN** a saved run has no ZIP
- **THEN** its report lists its shareable files one by one, each with Copy file and Show in Explorer
- **AND** the Copy button on its closed row is disabled and says there is no ZIP for this run

#### Scenario: Keep private material local
- **WHEN** a check log is written or a saved artifact is prepared for sharing
- **THEN** private PC details, legacy private notes, private process transcripts and raw camera recordings do not enter the share
- **AND** the original files from older runs remain unchanged

#### Scenario: Delete a run
- **WHEN** a person confirms Delete on a finished run
- **THEN** that run's report, ZIP and local files are removed together, the Results count drops by one, and no other run changes
- **AND** cancelling the confirmation keeps the run, and a running run cannot be deleted

#### Scenario: One folder per run
- **WHEN** a run is finalized
- **THEN** its report.json, logs and other files are in `.xrbuild/diagnostics/<test id>/<run id>/` under the person's folder, with no journal, evidence or copy reservation left there
- **AND** each file's folder button opens that folder, and the run's Debug log names it from `%USERPROFILE%` without the user name

#### Scenario: Recover an interrupted run
- **WHEN** the panel starts after a run was interrupted
- **THEN** the run is finalized in its own folder from the journal and evidence it kept there while active

#### Scenario: Move earlier runs once
- **WHEN** the panel starts and the app's earlier diagnostics folder still holds runs
- **THEN** each run's files move into its one folder, earlier report references keep resolving, and the emptied earlier folders are removed
- **AND** a file whose name is already taken in the new folder stays where it was, still listed, readable and deleted with its run

#### Scenario: Results while a test runs
- **WHEN** the page reads the test state again and no run was finalized or deleted since the last read
- **THEN** the saved results are not read from disk again
- **AND** a run that finishes or is deleted, from this panel or another, appears or disappears in Results on the next read

#### Scenario: A recorded result did not open
- **WHEN** a check reports a photo or take that was not stored, a Hands lane that drew nothing or a missing hand timeline export
- **THEN** report.json holds that reading with its reason and the run's outcome is incomplete
- **AND** a Hands source that refused, with its reason, is a result and does not make the run incomplete

#### Scenario: A result stored but broken
- **WHEN** a check reports a photo or take it stored, or a hand timeline export the panel made ready, that did not open again
- **THEN** report.json holds that reading with its reason and the run's outcome is failed, with a reason naming what did not open, such as `Hands take did not open again.`

#### Scenario: A check finds its own result wrong
- **WHEN** a check ends and names what it found wrong in what it tested, such as a setting that did not take effect or an answer of no to its own question
- **THEN** the run's outcome is failed and its reason is those findings in a few words each, while a run with a missing result and none wrong stays incomplete

### Requirement: Concise Debug Tests presentation
Debug Tests SHALL show concise, human-readable running and error messages while retaining technical diagnostics in saved evidence. Settings SHALL use a shared name-and-value format.

#### Scenario: Package preparation fails
- **WHEN** package preparation reports a lockfile conflict or an unrecognized error
- **THEN** the dialog shows one short plain sentence and the saved log and report retain the diagnostic without private PC details

#### Scenario: A test question
- **WHEN** a running test asks the person a question
- **THEN** the dialog shows that question in its own short words above its answers, and never a generic line such as Choose what you see in its place
- **AND** every Debug test's question is short enough for the dialog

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
- **THEN** one scrollable JSON block with a text-copy action appears before the run's ZIP
- **AND** questions and answers are not repeated in separate step rows

#### Scenario: No results yet
- **WHEN** a test's Results tab has no saved run
- **THEN** its empty note has the card's side padding above it, below it and at its sides

## ADDED Requirements

### Requirement: Substep dots are round

The dots of a running step's substeps SHALL each be a round dot of one size. The current substep SHALL be drawn in the interactive colour, done substeps in a quieter grey, and substeps to come in the plain dot colour.

#### Scenario: The current substep
- **WHEN** a running step shows its substep dots
- **THEN** the current dot is as round and as large as the others, never a wider pill, and done, current and to-come dots each have their own colour
- **AND** a screen reader still reads the row as Part 2 of 4
