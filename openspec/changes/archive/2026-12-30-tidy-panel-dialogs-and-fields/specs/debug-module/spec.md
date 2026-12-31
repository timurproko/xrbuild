## MODIFIED Requirements

### Requirement: Focused diagnostic checks in Debug
Debug SHALL offer Overlay and Tests modes, listing Overlay first and opening on Overlay when none was chosen. Tests SHALL provide a searchable Cases list with folding groups, a Run card with platform then app selection, plain prerequisites, independent step selection and header Start and Stop controls worded as in Apps. A running check SHALL show its instruction and large observation controls until it ends, without a live log, in a dialog that dims the page below the header.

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
- **AND** the test's dialog had opened below the header, dimming the page below it while the header stayed usable

#### Scenario: Move the test dialog
- **WHEN** a person drags the running test's dialog by its header band or its handle and the next step or question appears
- **THEN** the dialog stays where it was dropped, the header's Stop and capture stay visible and usable, and the dialog's answers stay reachable by keyboard
- **AND** a smaller window moves the dialog back inside it, while a confirmation such as deleting a result still dims the page

#### Scenario: App icons in the App list
- **WHEN** a person opens the Tests App dropdown
- **THEN** each app shows the icon it shows in Apps, and an app whose icon cannot load shows the shared fallback icon

#### Scenario: The test dialog shows it can be moved
- **WHEN** a test is running
- **THEN** its dialog has the Debug widgets' six-dot handle centred on its top edge, on a header band, darker than the body, that holds the test's name, its title and the Next and Stop test buttons
- **AND** a drag that starts on the band or the handle never selects text, the question's text can still be selected, and the handle's arrow keys move the dialog

#### Scenario: The page waits behind a running test
- **WHEN** a test is running
- **THEN** everything below the header, the bottom bar included, is dimmed with the app's dialog scrim and takes no clicks, while the header's Stop, capture and status stay usable
- **AND** the dimming ends and the page takes clicks again when the test ends

#### Scenario: The test dialog stays above the page's scrollbars
- **WHEN** the running test's dialog overlaps the Cases list's drawn scrollbar
- **THEN** the dialog, not the scrollbar, is drawn wherever they overlap

#### Scenario: The headset's state in Prerequisites
- **WHEN** a person selects a test that needs a Quest connected over USB
- **THEN** Prerequisites shows the Quest's connection as Apps does, and while it reads Disconnected over the cable pressing it refreshes the USB connection
