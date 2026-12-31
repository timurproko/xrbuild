## MODIFIED Requirements

### Requirement: Local diagnostic history and exact report references
Results SHALL present finalized runs by test with Jobs outcome colours. An expanded result SHALL show one copyable JSON report followed by its ZIP and the individual shareable files. The report SHALL retain exact paired-reader references, outcomes, reasons and accepted answers. Raw captures SHALL stay local and the Logs drawer SHALL show events only. Finished runs SHALL be deletable after confirmation.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture

#### Scenario: Outcome colours
- **WHEN** a run completed, failed, was interrupted, was stopped or is missing an observation
- **THEN** its edge and pill use the Jobs ok, err, err, neutral or warn colour with the words done, failed, interrupted, stopped or incomplete

#### Scenario: Copy one saved file
- **WHEN** a person chooses Copy file beside a finalized ZIP, report, legacy observations file or test log from the Windows panel computer
- **THEN** the panel resolves only that run's file by artifact ID and places the actual file on the Windows clipboard without changing the report text copy action
- **AND** if the request is remote or the write is unavailable or fails, the panel explains why, offers a download of the selected file and does not report clipboard success

#### Scenario: Read a partly run result
- **WHEN** a person opens a finalized run whose selected steps include a stop, failure or steps that did not run
- **THEN** the report text names the affected steps and the recorded reason when available, without duplicating them in rows above the report
- **AND** the header keeps the outcome badge and duration, and the report and test log have aligned right-hand copy and reveal icons without file badges

#### Scenario: Share all listed files
- **WHEN** a person opens a finalized result, including one created before ZIP sharing
- **THEN** the first file row is a ZIP named for the check and the run's date and time
- **AND** opening, copying or downloading it returns the complete archive with exactly the bytes available from the individually listed files, excluding the ZIP itself

#### Scenario: Save answers before leaving a step
- **WHEN** the person answers a wearer question and then presses Next or Stop
- **THEN** the accepted question and answer are present in JSON and no new `observations.txt` is written
- **AND** older runs keep their original local observations file and offer a shareable copy containing only published observations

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

### Requirement: Debug Tests selectable rows and case visibility
The Tests step rows SHALL share the Prerequisites row height, outer spacing and dividers without displaying a divider across either edge of a selected or hovered row. When Debug Tests opens or returns with a selected case, Cases SHALL open that case's group and reveal the whole row below its pinned heading without taking keyboard focus or following the selection while the person scrolls.

#### Scenario: Keep step highlights clean
- **WHEN** All steps or an individual step is selected or hovered, including in a narrow window
- **THEN** dividers appear between unhighlighted rows only, and the rows keep the Prerequisites spacing

#### Scenario: Return to a selected case
- **WHEN** Debug Tests opens or returns with its first case or a lower case selected
- **THEN** the group is open and the selected case is entirely visible below its heading, without preventing manual scrolling afterward

### Requirement: Running Debug Test dialog alignment
The running dialog SHALL show its selection on the left and align statuses and Stop test on the right. Preparation SHALL share the compact checklist rows. Dialog messages SHALL show only a setting name and value, or the shortest useful action or progress cue. Saved diagnostics SHALL keep technical detail without private PC details.

#### Scenario: Dialog status fits the shared row
- **WHEN** the dialog shows Running, Waiting, Done or Failed, including with a long selected step name in a narrow dialog
- **THEN** the selected step text remains readable on the left and the status stays aligned with the preparation statuses and Stop test action on the right

#### Scenario: Watch a setting change
- **WHEN** a running step changes a setting such as Anti-aliasing or Render scale
- **THEN** the dialog shows the panel's setting name, a colon and its value, with no trailing sentence or punctuation

#### Scenario: An error during preparation
- **WHEN** a package build is refused because the workspace dependencies need rebuilding
- **THEN** the dialog tells the person to choose Rebuild without displaying the operation, route, status code or internal error text
- **AND** if the error is unrecognized, the dialog uses one short sentence directing the person to the log
