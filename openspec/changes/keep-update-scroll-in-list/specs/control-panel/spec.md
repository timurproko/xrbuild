## MODIFIED Requirements

### Requirement: Review what Update brings

Choosing Update SHALL open its dialog on a plain list of what Update would apply, read with Git alone, grouped Core then Workspace, each change with its pull request number, name and folded details. Only a checkout with changes, or one that could not be read, SHALL be listed. A primary Update, with no tooltip, SHALL start the update, and Cancel SHALL appear only while it runs. Update in the status bar SHALL open on the list read before it showed, at once.

#### Scenario: Opening from the status bar

- **WHEN** the person clicks Update in the status bar
- **THEN** the dialog opens at once on the list read before Update showed, with no checking step, titled with the count over "Checked origin" and how long ago that read was
- **AND** it reads origin again behind the list and redraws it from that read, and a read that fails leaves the list as it was

#### Scenario: Changes are coming

- **WHEN** the person chooses Update with no list read, such as from a maintenance link, and either checkout is behind origin's default branch
- **THEN** while it checks the dialog is the small progress dialog with a spinner, "Checking for updates", one line and the corner close, and no list or button
- **AND** it then grows into the new list without a jump, titled with the count over "Checked origin just now.", and its only button is the primary Update

#### Scenario: One checkout has nothing new

- **WHEN** only one checkout is behind origin's default branch
- **THEN** the other checkout is not listed, heading included

#### Scenario: Reading a change's details

- **WHEN** the person opens a change's details
- **THEN** its description shows in the inset block a job's output uses in Jobs, with its copy button, and scrolls with the change list instead of inside the block

#### Scenario: Scrolling the review

- **WHEN** the changes and any expanded details exceed the space available for the list
- **THEN** only the list scrolls; the title, corner Close and bottom actions remain visible

#### Scenario: Closing the review

- **WHEN** the person uses the corner close or Escape before pressing Update, while it checks or on the list
- **THEN** the read stops, no update job starts and no checkout, index or file changes
- **AND** the panel log records no error for the read it stopped, while a read that fails on its own is still logged

#### Scenario: Nothing new

- **WHEN** both checkouts match origin's default branch and no earlier update is unfinished
- **THEN** the dialog says it is already up to date, lists no checkout and offers only Close

#### Scenario: Origin cannot be read

- **WHEN** neither checkout can be read
- **THEN** the dialog says it could not check, keeps the last list's changes under a warning and offers only a primary Retry
- **AND** when only one checkout cannot be read, it keeps Update, adds Retry, lists that checkout with its warning and does not pin it

### Requirement: The capture menu shows each kind's icon

The run bar's capture menu SHALL start each kind's row with the icon the capture button shows for that kind, a camera for Photo and a hand for Hands, in the row's own colour, using the 18 px option icon size. The menu SHALL contain only Photo, Video and Hands. Unavailable rows SHALL be disabled without reason text or tooltips and SHALL enable when available. The chosen row SHALL keep its check at the right. The icons SHALL leave the menu as wide as it was, with no name cut.

#### Scenario: Opening the capture menu
- **WHEN** a person opens the capture button's menu with Photo chosen and Hands unavailable
- **THEN** Photo shows the camera and Hands the hand at the start of the row, Photo in the accent colour with its check at the right and Hands dimmed with its icon

#### Scenario: The menu's width
- **WHEN** the capture menu opens
- **THEN** it is as wide as before the icons, and every name shows whole

### Requirement: Headset VR Environment control

For a Headset app with Output VR, Build Display SHALL show an Environment section directly under Output with the standard settings divider, a Color swatch and no View type select. The swatch SHALL leave the standard card padding below it when there is no status or warning. Output MR SHALL hide Environment without discarding the choice. An app saved with an HDR choice by a test build SHALL open as Color.

#### Scenario: Choose a color

- **WHEN** the person picks a color
- **THEN** it is saved with the app's Headset choices and applies to Run, Build and Publish

#### Scenario: Output MR

- **WHEN** Output is MR
- **THEN** Environment is hidden and the saved color is kept

#### Scenario: Pressing beside the swatch

- **WHEN** a person hovers or presses the empty space beside the Color swatch
- **THEN** the swatch does not highlight and the picker stays closed
- **AND** the swatch itself opens the picker by pointer or keyboard

### Requirement: The Apps creation action stays reachable beside long project lists

Where New project is present, the Apps sidebar SHALL keep its existing styling, spacing and keyboard order. It SHALL pin the action in a footer only if its tallest project row and sticky heading can fit together in the remaining scrollport. Otherwise, the action SHALL stay at the end of the uncapped sidebar and the page SHALL scroll the entire list.

#### Scenario: Projects overflow the sidebar

- **WHEN** the project list overflows but its tallest row and sticky heading can fit together above New project
- **THEN** New project stays visible at the bottom of the card while the list scrolls, with a subtle separator or fade when list content continues below its visible area
- **AND** the final project can be fully scrolled into view above New project, and the action follows the list controls in keyboard order

#### Scenario: Pinning would obscure a full project row

- **WHEN** the tallest project row and sticky heading cannot fit together above a pinned New project action
- **THEN** the page scrolls to reveal the full rows and New project at the end of the sidebar without a nested height cap
- **AND** a focused New project button stays visible and focused when it moves into the list, and the action pins again when the measured space is sufficient

#### Scenario: A status bar drawer opens or closes

- **WHEN** a status bar drawer opens or closes, whether or not its height makes the project list scroll
- **THEN** the pinned action keeps its standard gap above it and card inset below it, and moves only with the card’s bottom edge

## ADDED Requirements

### Requirement: Progress dialog logs use the available height

A shared progress dialog with a visible log SHALL let the log shrink to the available height without adding a dialog scrollbar when its title and actions fit.

#### Scenario: Log in a short window

- **WHEN** a progress dialog opens with a long log in a short window
- **THEN** the log scrolls and the header and actions stay visible

### Requirement: Compact choice targets

Shared checkboxes and radios SHALL answer only on the control and its label, and a toggle pill SHALL answer only on the visible pill. Empty space after a choice SHALL neither highlight nor activate it.

#### Scenario: A checkbox in a wide settings column

- **WHEN** a person clicks after the checkbox label
- **THEN** the checkbox stays unchanged
- **AND** clicking the label still toggles the checkbox

### Requirement: Labelled compact controls align with dropdowns

Labelled switch and choice fields SHALL centre their visible controls in a dropdown-height track under the label, without expanding the hit target. A colour swatch beside other form fields SHALL align with a dropdown in the same grid; a standalone swatch SHALL retain its intrinsic height.

#### Scenario: Voice Assistant and Runtime switches

- **WHEN** a person views the Voice Assistant choices beside When unsure or the Runtime Fullscreen and Camera fields
- **THEN** each switch track sits in the centre of a dropdown-height control row under its label
