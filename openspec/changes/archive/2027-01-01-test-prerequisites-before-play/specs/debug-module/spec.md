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
- **WHEN** the running step has a single question or instruction, or the test has not reached its first step
- **THEN** no dots show, and the window names the first step: preparation is done under Prerequisites before Play, so the window shows no preparation checklist

#### Scenario: A relaunch question keeps the dots
- **WHEN** a running step asks whether to relaunch the step or save the failure
- **THEN** the dots stay as they were, and after a relaunch only the dots of the substeps it runs again turn back to still to come

#### Scenario: A long title beside the header buttons
- **WHEN** a step with a long title, such as the longest of every test, Foveation 0, then 1 · Anti-aliasing On, layer without depth, runs in a wide or narrow window
- **THEN** no buttons sit beside the title: it uses the header's full width, because the dialog holds only the answers, Other and Record below the instruction, and Stop and Next step sit in the page header's run control

#### Scenario: Stop and Next step in the page header
- **WHEN** a test runs, in any state, Blocked before its first step included, on any platform
- **THEN** the page header's run control shows Stop, then Next step, then the camera and Running, each visible and pressable above the hidden page and reached by keyboard
- **AND** Stop ends the test, and Next step, with the tooltip Next step, ends the wait or measurement the step is in; it is enabled only while the step can move on and no question is open, and otherwise disabled in its place
- **AND** between tests the run control shows Start with Next step disabled in its place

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
- **AND** until the test has opened its app, the camera stays disabled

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
