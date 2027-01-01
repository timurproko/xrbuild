## MODIFIED Requirements

### Requirement: Focused diagnostic checks in Debug
Debug SHALL offer Overlay and Tests modes, listing Overlay first and opening on Overlay when none was chosen. Tests SHALL provide a searchable Cases list with folding groups, a Run card with platform then app selection, plain prerequisites, independent step selection and header Start and Stop controls worded as in Apps. A running check SHALL show its instruction and large observation controls until it ends, without a live log, in a dialog that hides the page between the header and status bar.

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
- **THEN** the dialog's title names the active part, with the test's step count, such as Step 2 of 3, directly below it at the title's left and Running at the right, on the edge of the step rows' pills, and an actionable question below them while the state remains Running

#### Scenario: The substeps of a step
- **WHEN** the running step gives the person more than one question or instruction to act on
- **THEN** a row of small dots above its instruction shows each of them as done, current or still to come, and a screen reader reads it as Part 2 of 4
- **AND** the row's length is fixed when the step starts, or before its first substep when the step learns it then, and the row never grows or moves back, fills a substep the run skips and keeps one dot for a question asked again

#### Scenario: No dots for one substep or preparation
- **WHEN** the running step has a single question or instruction, or the test is still preparing
- **THEN** no dots show, and preparation keeps its numbered checklist under Prepare test

#### Scenario: A relaunch question keeps the dots
- **WHEN** a running step asks whether to relaunch the step or save the failure
- **THEN** the dots stay as they were, and after a relaunch only the dots of the substeps it runs again turn back to still to come

#### Scenario: A long title beside the header buttons
- **WHEN** a step with a long title, such as the longest of every test, Foveation 0, then 1 · Anti-aliasing On, layer without depth, runs in a wide or narrow window
- **THEN** no buttons sit beside the title: it uses the header's full width, because the dialog holds only the answers, Other and Record below the instruction, and Stop and Next step sit in the page header's run control

#### Scenario: Stop and Next step in the page header
- **WHEN** a test runs, in any state, preparation and Not ready included, on any platform
- **THEN** the page header's run control shows Stop, then Next step, then the camera and Running, each visible and pressable above the hidden page and reached by keyboard
- **AND** Stop ends the test, and Next step, with the tooltip Next step, ends the wait or measurement the step is in; it is enabled only while the step can move on and no question is open, and otherwise disabled in its place
- **AND** between tests the run control shows Start with no Next step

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
- **THEN** the first card is titled Run in the header Prerequisites uses, and holds Platform, with nothing beside its platform tabs, then App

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
- **AND** the test's dialog had opened below the header, hiding the page between the header and the status bar while both stayed usable

#### Scenario: Move the test dialog
- **WHEN** a person drags the running test's dialog by its header band or its handle and the next step or question appears
- **THEN** the dialog stays where it was dropped, the header's Stop, Next step and capture stay visible and usable, and the dialog's answers stay reachable by keyboard
- **AND** a smaller window moves the dialog back between the header and the status bar or open drawer, while a confirmation such as deleting a result still dims the page

#### Scenario: App icons in the App list
- **WHEN** a person opens the Tests App dropdown
- **THEN** each app shows the icon it shows in Apps, and an app whose icon cannot load shows the shared fallback icon

#### Scenario: The test dialog shows it can be moved
- **WHEN** a test is running
- **THEN** its dialog has the Debug widgets' six-dot handle centred on its top edge, on a header band, darker than the body, that holds the test's name, its title and the step count with Running
- **AND** a drag that starts on the band or the handle never selects text, the question's text can still be selected, and the handle's arrow keys move the dialog

#### Scenario: The page waits behind a running test
- **WHEN** a test is running
- **THEN** the page between the header and the status bar is hidden by an opaque layer in the page's own surface color, so nothing of it shows through in the light or dark theme or wherever the dialog is dragged, and takes no clicks, its drawn scrollbars included, while the header's Stop, capture and status and the status bar stay undimmed and usable
- **AND** the layer goes and the page takes clicks again when the test ends

#### Scenario: The test dialog stays above the page's scrollbars
- **WHEN** the running test's dialog overlaps the Cases list's drawn scrollbar
- **THEN** the dialog, not the scrollbar, is drawn wherever they overlap

#### Scenario: The headset's state in Prerequisites
- **WHEN** a person selects a test that needs a Quest connected over USB
- **THEN** Prerequisites shows the Quest's connection as Apps does, and while it reads Disconnected over the cable pressing it refreshes the USB connection

#### Scenario: A photo while a test runs
- **WHEN** a running test has opened its app and asks a question
- **THEN** the header camera takes a photo of that app as in a normal run, and Recordings opened from the status bar shows it without a reload
- **AND** Copy image in its viewer puts the photo on the clipboard while the test keeps the same question
- **AND** while the test prepares its app and no app is running yet, the camera stays disabled

#### Scenario: A drawer beside a running test
- **WHEN** a person opens Recordings, Jobs or Logs from the status bar while a test runs
- **THEN** the drawer, its drawn scrollbars included, is undimmed and usable, and the dialog and its opaque layer end above the drawer's top edge, clear of its controls in a small window too
- **AND** closing the drawer returns the dialog to its place, still asking the same question

#### Scenario: Escape beside a running test
- **WHEN** a person presses Escape with a photo viewer or a drawer open beside a running test
- **THEN** Escape closes the photo viewer first, then the drawer, and never stops, answers or hides the test

#### Scenario: A photo outlives the test's copy
- **WHEN** a test that took a photo of its app ends and removes its copy of the app
- **THEN** the photo stays in Recordings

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

### Requirement: Each Debug test step shows its latest result
Each step in a Debug test's Tests list SHALL show, at its right, the outcome of the newest saved or running result that reached it on the platform and app chosen in Run, whether it is selected or not. The labels SHALL come from the saved results, so they stay after switching tests or reloading, and SHALL go with a deleted result.

#### Scenario: Steps a run reached
- **WHEN** a run of All steps finished two steps and failed on the third
- **THEN** All steps shows Failed, the first two steps show Done and the third shows Failed, with no label on the steps it did not reach
- **AND** the labels stay when another step is selected, another test is chosen and chosen again, or the page is reloaded

#### Scenario: A step run again
- **WHEN** a step was run on its own after an All steps run that reached it
- **THEN** that step shows the newer run's outcome

#### Scenario: A running test
- **WHEN** a test is running
- **THEN** All steps or the running step shows Running, and each step it finished shows Done

#### Scenario: Another platform or app
- **WHEN** the platform or app chosen in Run differs from the one a result was taken on
- **THEN** that result labels no step, and the labels show that platform and app's own latest results, or none
- **AND** a result taken with an older XR Build version still labels its steps until a newer run or a deletion replaces it

#### Scenario: A deleted result
- **WHEN** the result behind a step's label is deleted
- **THEN** the step shows the next newest result that reached it, or no label

### Requirement: Substep dots are round

The dots of a running step's substeps SHALL each be a round dot of one size. The current substep SHALL be drawn in the interactive colour, done substeps in a quieter grey, and substeps to come in the plain dot colour.

#### Scenario: The current substep
- **WHEN** a running step shows its substep dots
- **THEN** the current dot is as round and as large as the others, never a wider pill, and done, current and to-come dots each have their own colour
- **AND** a screen reader still reads the row as Part 2 of 4
