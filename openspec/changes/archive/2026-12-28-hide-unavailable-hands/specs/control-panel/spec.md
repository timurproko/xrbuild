## ADDED Requirements

### Requirement: Hands is listed only where it runs

Run's Input SHALL list Hands only where the app's Hands preset can run hand tracking on the current platform. Elsewhere
Hands SHALL NOT be listed, not even as unavailable, and a saved Hand input SHALL stay saved for a platform that runs it.
Until the plugins answer, a saved Hands SHALL show checked under its own name. A Run started where Hands is hidden SHALL
start without hand input, say why once in its log, and open no error dialog.

#### Scenario: Browser with a native-only tracker
- **WHEN** a Browser app has Hand input saved and its tracker runs natively only
- **THEN** Input lists Mouse and Keyboard without Hands, and Play starts the app without hand input, with one log line naming why

#### Scenario: Editing the shown inputs
- **WHEN** the person changes Mouse or Keyboard while Hands is hidden
- **THEN** the saved Hand input is kept, and Hands shows checked again once the platform can run it

### Requirement: Locked Platform tabs have no tooltip

While an app runs or starts, the Platform tabs SHALL stay disabled and SHALL show no tooltip.

#### Scenario: Hovering a locked Platform tab
- **WHEN** an app is launching and the person hovers Browser, Desktop or Headset
- **THEN** the tab stays disabled and no tooltip appears

### Requirement: A plugin's run controls follow its console tabs

While a plugin has console tabs and the person unticks every one of them under Panels in More, the header run controls
that plugin contributes SHALL be hidden. Ticking one of its tabs again SHALL show them. The choice SHALL hold across
reloads, as the tab choice does.

#### Scenario: Recordings hidden
- **WHEN** the person unticks Recordings under Panels
- **THEN** the Record button beside Pause leaves the header, and it returns when Recordings is ticked again

### Requirement: Job titles start with a capital letter

Every job title the panel starts SHALL begin with a capital letter, so the Jobs list and its log lines read alike.

#### Scenario: Embedded projects refresh after Rebuild
- **WHEN** a Rebuild refreshes the embedded projects
- **THEN** Jobs lists `Update embedded projects (after Rebuild)`

## MODIFIED Requirements

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL show More before its console tabs. Its More menu SHALL list available console visibility choices in Panels, followed by a separator when there are panel choices, then Rebuild and Restart. Restart remains listed when it is not needed. Unavailable actions SHALL be disabled with a reason. Restart SHALL be disabled while an app runs, and Rebuild SHALL be disabled while an app runs or a Rebuild runs.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild
- **THEN** a full rebuild starts

#### Scenario: Rebuild all below the tabs
- **WHEN** the person opens More with console tab choices
- **THEN** the separator follows the Panels choices and precedes Rebuild and Restart, in that order

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** More stays in place and offers Restart and Rebuild, and only an available Update appears at the bar's right end

#### Scenario: Sides of the bar
- **WHEN** a page shows the status bar with Update available
- **THEN** it reads More, Jobs, Logs, Debug and any contributed tab from the left, and Update ends at the standard right page inset

#### Scenario: App running
- **WHEN** an app runs and the person opens More
- **THEN** Restart and Rebuild are disabled with the reason Stop the running app first

#### Scenario: Rebuild running
- **WHEN** the status bar shows Rebuilding and the person opens More
- **THEN** Rebuild and Restart are disabled with the reason Rebuild in progress

### Requirement: Unavailable runtime choices stay selected

An applicable saved but unavailable display, monitor, tracker or other runtime option SHALL remain selected and read as its name followed by “(not available)”. A saved Hand input that cannot run on the current platform is hidden from Input instead, as Hands is listed only where it runs. After capability discovery, the panel SHALL explain why Run is blocked until an available choice is made. It SHALL NOT substitute, fall back or offer a bypass confirmation.

#### Scenario: Provider or monitor disappears
- **WHEN** a selected display provider or monitor disappears after capabilities have loaded
- **THEN** General still displays that choice, the disabled Start action explains the blocker and a new Run is not admitted from any workflow tab
- **AND** no working or library value is rewritten merely because availability changed

#### Scenario: Choose a newly enumerated monitor
- **WHEN** the person chooses a newly enumerated screen from General
- **THEN** the panel verifies the current choice before binding and saving it; a stale selection is refused with refresh guidance, without changing the saved choice or rebinding a preset

#### Scenario: Remove a missing choice
- **WHEN** the person replaces a selected unavailable value
- **THEN** an unavailable selected item can be removed or replaced but not newly chosen from available options
- **AND** fixing the working copy clears the blocker and leaves the saved preset unchanged; the menu shows Custom unless another preset matches

### Requirement: Headset apps omit the Hands settings

The Hands group SHALL be shown only when the current Run platform uses an applicable Hands preset and hand input. It SHALL NOT appear for self-tracking Headset or a Browser unable to use the chosen tracker. Hiding the group SHALL NOT remove the saved Hand intent.

#### Scenario: Headset selected
- **WHEN** a hand-input app's Run platform becomes Headset
- **THEN** Settings omits the Hands preset group and only applicable Headset input controls are offered

#### Scenario: Browser with native-only hands
- **WHEN** a Browser app retains Hand input with a native-only tracker
- **THEN** the Hands tab is absent, General does not list Hands while the choice stays saved, and switching to a compatible Desktop platform shows its own applicable Hands group
