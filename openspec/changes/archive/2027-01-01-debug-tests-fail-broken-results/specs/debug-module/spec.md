## MODIFIED Requirements

### Requirement: Local diagnostic history and exact report references
Results SHALL present finalized runs by test with Jobs outcome colours and show one JSON report followed by the saved files. The report SHALL retain each accepted question and answer with private PC details removed. Each run SHALL keep its files in one folder named for its test and run, and offer one ZIP of its shareable files before the individual file actions. Raw private captures SHALL stay local and the Logs drawer SHALL show events only. Finished runs SHALL be deletable after confirmation.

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
