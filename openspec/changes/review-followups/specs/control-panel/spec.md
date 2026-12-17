# Control panel delta

## ADDED Requirements

### Requirement: Run settings receipt refresh survives an older failed read

A receipt refresh notification received during an older passive read SHALL remain pending if that read fails. The next fresh read SHALL use the normal revision checks and the action's existing bounded wait; the panel SHALL NOT replay an action.

#### Scenario: An older passive read fails after a receipt notification
- **GIVEN** a page has acknowledged Run settings and is passively reading them again
- **WHEN** a receipt refresh is announced and the older read fails
- **THEN** the panel starts a fresh read and a workflow action uses the refreshed receipt if that read finishes within its existing wait

### Requirement: Settings shows the Reset kept report

After Reset Run settings succeeds, Settings SHALL show each kept path with its reason from the Reset response. A failed read of the refreshed settings SHALL NOT replace or truncate that report.

#### Scenario: Reset removes a foreign slot but leaves two unreadable documents
- **WHEN** a confirmed Reset removes a foreign active slot and the response reports two unreadable documents kept
- **THEN** Settings names both paths and their respective reasons, even if the following read reports just one unreadable document

## MODIFIED Requirements

### Requirement: Maintenance status bar

Every panel page SHALL show at most one needed action at bottom-left: Restart, then Rebuild, then Update. Pending unswapped browser assets SHALL count as Restart needed. A failed Update SHALL NOT change priority; an active Update SHALL block Restart and Rebuild. Blocked actions SHALL be disabled with a reason. The actions SHALL keep distinct colours and hover reasons and SHALL NOT appear in the header or its menu.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** no maintenance action shows, and the bar keeps its height and console items

#### Scenario: Update available
- **WHEN** new commits are available but no restart or rebuild is needed
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the latest Update failed and higher-priority work is needed
- **THEN** only the highest-priority needed action shows, never a second chip beside Update

#### Scenario: Rebuild needed
- **WHEN** host sources changed, no restart is needed and Update is available
- **THEN** only Rebuild shows, with its reason on hover, and clicking it starts Rebuild

#### Scenario: A failed Rebuild can be recovered by Update
- **WHEN** the latest maintenance attempt was a failed Rebuild, Restart is not needed, and an available Update can run
- **THEN** Update is the only chip so it can pull the fix and rebuild; when Update is blocked, Rebuild keeps priority

#### Scenario: Jobs history is cleared during recovery
- **WHEN** the person clears finished Jobs after a failed Rebuild and Update is still the available recovery
- **THEN** the cleared jobs disappear from history but the only maintenance chip is still Update, including after a page reload in the same panel session
- **AND** an older jobs snapshot cannot restore a cleared job or change the visible chip, while a later maintenance attempt supersedes the earlier one for priority

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** only Restart shows in its colour, and clicking it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap
- **THEN** Restart is needed with Panel files changed on hover until a fresh document loads

#### Scenario: Rebuild and browser assets both pending
- **WHEN** components need a rebuild and a browser-asset change needs a restart
- **THEN** only Restart shows until it is satisfied, and Rebuild then shows if still needed

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed, or Update is active while Restart or Rebuild is needed
- **THEN** the visible action is disabled with the blocking reason on hover

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Closing a fullscreen app asks for confirmation

The X SHALL open a centred confirmation rather than close directly. The confirmation SHALL be raised in 3D without hiding the world, suspend app UI as complete groups, and accept mouse, hand poke and hand-ray presses. Cancel SHALL have initial focus. Dismissal SHALL restore the same UI and block the dismissing gesture from reaching the app.

#### Scenario: Confirm for a station to restart the app
- **WHEN** a user opens confirmation and presses Confirm in a fullscreen station package
- **THEN** the runtime requests native host closure once without restoring the suspended UI

#### Scenario: Cancel or dismiss
- **WHEN** the user chooses Cancel, presses Escape, or clicks the backdrop
- **THEN** confirmation dismisses, the previously visible app UI returns in the same state, and the owned gesture cannot operate the app

#### Scenario: An existing fingertip overlaps a button as the sheet opens
- **WHEN** the sheet opens underneath a stationary fingertip
- **THEN** the finger cannot press a button until the sheet stops moving and the finger exits and re-enters its press zone

#### Scenario: A key is held through modal takeover or dismissal
- **WHEN** the modal takes over while the app holds a key, or a key first claimed by the modal or its dismiss guard remains held
- **THEN** a key held by the app receives a matching release at the original target visible to capture (a host for a hidden closed-shadow target)
- **AND** modal-owned repeats and physical releases cannot reach the app

#### Scenario: Composed app UI is suspended
- **WHEN** the confirmation opens over UI with detached hint art, captions, or graphs present
- **THEN** the full UI groups are hidden in both eye views while the world remains visible, and the dialog has its own disparity while the X stays at the screen plane

### Requirement: Panel errors use a shared copyable dialog

The panel SHALL use a shared error dialog for generic errors and failed Updates, with a title, short explanation, copyable monospace diagnostics and Close. Failed Updates SHALL also offer Retry. The detailed text SHALL NOT be repeated in a tooltip. The design system and its Dialogs gallery SHALL document and demonstrate the same component.

#### Scenario: An Update reports many conflicting files
- **WHEN** Update fails because incoming changes would overwrite several local files
- **THEN** Update needs attention offers Retry and Close, with a short recovery summary and complete Core, Workspace and pending details in the copyable block
- **AND** the copy action includes every reported conflicting file without truncation

#### Scenario: A generic action error opens the shared dialog
- **WHEN** an action has a real error that does not have a dedicated recovery flow
- **THEN** Something went wrong uses the same component with accessible Close and Copy actions and its original diagnostic text

#### Scenario: A generic failure arrives during Update recovery
- **WHEN** an Update error is open and a generic error arrives
- **THEN** Update diagnostics and actions remain available until dismissed, and the generic error is presented afterwards

#### Scenario: Retry progress is dismissed while a response is still pending
- **GIVEN** a generic error is queued behind a failed Update
- **WHEN** the person clicks Retry and dismisses its progress dialog while the start response or job-status read is still pending
- **THEN** the queued error opens without waiting, and a late response neither reopens progress nor cancels or duplicates the Update

#### Scenario: An Update begins after desktop setup
- **WHEN** installing a desktop prerequisite closes its own progress and the person confirms Update in the ready checklist
- **THEN** fresh Update progress opens, and a failure offers the shared error notice with Retry unless the person dismisses progress
