## ADDED Requirements

### Requirement: Debug Test builds are Prerequisites before Play

Everything a Debug Test needs built, or brought by Update, SHALL be listed in the page's Prerequisites, one row per item: the XR Build host, the hand tracker, its camera recorder, the bench:hands commands, Ascendis's build and Smoothing. A missing item SHALL offer Rebuild or Update, which run as the panel menu runs them. Play SHALL stay disabled, with a short reason, until every item is ready, and the start SHALL read them again.

#### Scenario: A stale hand tracker
- **WHEN** a person selects Camera view on Desktop and the hand tracker is older than its source
- **THEN** Prerequisites shows XR Build host Ready and Hand tracker with Older than its source and Rebuild
- **AND** Play is disabled with the tooltip Rebuild Hand tracker first, and Rebuild opens the panel's Rebuild window; once it ends the rows are read again

#### Scenario: A workspace without bench:hands commands
- **WHEN** a person selects Tune and the workspace's bench:hands lacks a command a step uses
- **THEN** the bench:hands row names the missing command and offers Update

#### Scenario: The start reads them again
- **WHEN** a build stops being ready between the last read and Play
- **THEN** the start refuses with the item and the job to run under Prerequisites, such as Hand tracker is not ready. Rebuild it under Prerequisites., and the test does not start

#### Scenario: What each test lists
- **WHEN** a person selects a camera or skeleton layer test
- **THEN** Camera view lists the host and hand tracker; Recordings lists the camera recorder and bench:hands; Turn and Tune list the host, hand tracker, camera recorder, bench:hands and Ascendis; Shake lists Smoothing for its steps with a skeleton layer

### Requirement: Prerequisites row buttons are the setup button

Every button in a Debug Test's Prerequisites rows SHALL be the setup button the Hands page's layer Install uses: Install, Update, Retry and Rebuild. Rows SHALL keep one height whether they show a badge or a button, and their badges and buttons SHALL line up at the right edge.

#### Scenario: A row with Install
- **WHEN** Prerequisites shows the Packaging library row with its license and Install beside Ready rows
- **THEN** Install is as high as the Ready badges, every row has one height, and the right edges line up

### Requirement: Prerequisites fold to a summary

The Prerequisites card SHALL fold from a chevron at its heading's right, remembered as other folding cards are. Folded, its heading SHALL show "X of Y Ready", counting rows with a state and no notes, green when all are ready and amber otherwise, then at most one state to act on that is not an install, worded as its row: Busy first, then Disconnected or Asleep. Asleep SHALL not read as a blocker, since Play wakes the Quest.

#### Scenario: Folded with the Quest asleep
- **WHEN** a person folds Prerequisites while every row is ready and the Quest reads Asleep
- **THEN** the heading shows a green "3 of 3 Ready" and a neutral Asleep, and Play stays enabled

#### Scenario: Folded with the Quest disconnected
- **WHEN** the Quest reads Disconnected
- **THEN** the heading shows an amber "2 of 3 Ready" and an amber Disconnected, Play is disabled with the Quest's reason, and the card stays folded after a reload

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
- **THEN** a warning notice explains it and Start cannot start the test, with the same short reason as its tooltip
- **AND** a notice about the app, such as Select UI Kit for the embedded package check., sits in Run right below the App dropdown, or below Installed Windows app for the installed package test, and never in Prerequisites
- **AND** choosing the right app removes the notice, and a Prerequisites block that held only that notice disappears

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
- **THEN** the first card is titled Run in the header Prerequisites uses, and holds Platform, with nothing beside its platform tabs, then App, or Installed Windows app for the installed package test, then any notice about that choice
- **AND** Prerequisites holds only what must be installed, built, connected or ready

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
- **AND** Play waits for a Quest as the Apps page's Play does, with the Quest's reason as its tooltip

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
