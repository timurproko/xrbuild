# Control panel delta

## ADDED Requirements

### Requirement: Update collision checks follow the incoming change
Update SHALL find untracked or ignored local paths that collide with incoming source by asking only about incoming paths and their parents, never by listing the whole worktree. Its cost SHALL follow the size of the update, not the amount of ignored build output, and every colliding path SHALL still be refused before anything is written.

#### Scenario: Large ignored build output
- **WHEN** Update runs in a workspace holding millions of ignored build files unrelated to the incoming change
- **THEN** the collision check completes without listing those files and the panel keeps running

#### Scenario: Local file where incoming needs a folder
- **WHEN** an untracked local file sits at a parent path of an incoming source file
- **THEN** Update refuses that repository naming the local file and leaves the index and worktree unchanged

### Requirement: A pending platform choice survives project reloads
A platform chosen on an app SHALL stay selected from the click until its save completes, including when the project list reloads meanwhile; a newer choice made during the save SHALL be the one shown and saved. A failed save SHALL return the selector to the saved platform.

#### Scenario: Reload during the save
- **WHEN** the project list reloads while a chosen platform is still being saved
- **THEN** the selector keeps showing the chosen platform and does not return to the previous one

#### Scenario: Save refused
- **WHEN** the platform save fails
- **THEN** the selector shows the platform the server still holds, also after a later reload

### Requirement: Status bar top line
The status bar SHALL show a one-pixel top line in the card outline colour across its full width, in every theme, and the page's bottom fade SHALL end above that line rather than cover it.

#### Scenario: Page content behind the bar
- **WHEN** a page with the bottom fade shows the status bar
- **THEN** the bar's top line is visible between the fade and the bar

### Requirement: App Hands preset has no unavailability sentence
An app's Hands preset field SHALL show only its label, the preset choice and the status pill. It SHALL NOT show a sentence under the field explaining why Hand input does not run on the selected platform; the pill's hover text carries the reason.

#### Scenario: Hand input unavailable on the selected platform
- **WHEN** an app's preset cannot provide Hand input on the selected Build or Publish platform
- **THEN** the field shows the preset and its status pill with no explanatory sentence below

### Requirement: Hands applies reads slower than its poll

The Hands page SHALL apply a state read that takes longer than its polling interval. A periodic poll SHALL NOT start while a read is still in flight, so the page's editors mount and its tabs switch on slow workspaces.

#### Scenario: Reads slower than the poll

- **WHEN** every Hands state read takes longer than the polling interval
- **THEN** the adjustment editor still mounts and choosing another tab switches to it

### Requirement: Segmented choices share the dropdown hover

An unselected, enabled segmented choice SHALL show on hover the same fill and border colour as a hovered dropdown, not the accent tint. The pressed choice SHALL look the same hovered as at rest.

#### Scenario: Hovering an unselected choice

- **WHEN** the pointer is over an unselected segmented choice
- **THEN** its fill and border match a hovered dropdown

#### Scenario: Hovering the pressed choice

- **WHEN** the pointer is over the pressed segmented choice
- **THEN** its accent fill and border are unchanged

### Requirement: Embed stays usable during a platform save

The Build Embed toggle SHALL stay enabled while a platform choice for the same app is being saved. A choice made during that save SHALL be shown immediately and SHALL be written only after the platform save completes, onto the saved manifest, so neither write undoes the other.

#### Scenario: Toggling during the save

- **WHEN** a platform save is pending and the person changes Embed
- **THEN** the toggle shows the new value, no second manifest write starts until the platform save completes, and both the platform and the Embed value are then saved

### Requirement: Hands tabs make room for a late tab action

The Hands side panel tab bar SHALL choose between labelled tabs, icon tabs and the overflow menu again whenever a tab action is added, removed or changes size, so an action that appears after the page loaded stays inside the panel.

#### Scenario: Preset action arrives after the tabs

- **WHEN** labelled tabs fill the bar and the preset action is then added and filled
- **THEN** the tabs become icons and the action stays inside the bar

### Requirement: Dev snapshots keep installed packages whole

A development snapshot SHALL copy folders named build or builds when they are inside node_modules, because they are published package content, while still omitting build caches elsewhere in the workspace.

#### Scenario: Package that ships its entry in build

- **WHEN** a snapshot is made of a workspace whose installed package keeps its entry file in a build folder
- **THEN** the snapshot's copy of that package contains the build folder and workspace build caches are still omitted

## MODIFIED Requirements

### Requirement: Maintenance status bar

Every panel page SHALL show a status bar along the bottom with Restart, Rebuild and Update at its left, in that order, and not in the menu or header. Only the highest-priority needed action SHALL show: Update, else Rebuild, else Restart, coloured with its reason on hover, or disabled with the reason while blocked; after a failed Update the next lower needed action SHALL show beside it. A successful Update SHALL rebuild and restart as needed, and a successful Rebuild SHALL restart when needed.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the left side of the bar is empty, keeping its height and the console items on the right

#### Scenario: Update available
- **WHEN** new commits are available while a rebuild or restart is also needed
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the most recent Update failed and is still available while a rebuild or restart is needed
- **THEN** Rebuild shows beside Update, or Restart when no rebuild is needed, until an Update is retried or succeeds

#### Scenario: Rebuild needed
- **WHEN** host sources changed and no update is available
- **THEN** Rebuild shows in its colour with Host sources changed on hover, Restart is hidden, and clicking Rebuild runs it

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** only Restart shows in its colour, and clicking it restarts the panel

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed
- **THEN** Restart shows disabled with "Desktop setup in progress" on hover, and comes back when the setup ends

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Port switching omits the setup continuation hint

Startup progress SHALL never show a setup-continuation hint: while checking, installing, starting or switching ports, including after reload, the dialog footer SHALL carry no text. Only a failed startup SHALL show footer guidance, naming Retry.

#### Scenario: Confirmed switch is in progress
- **WHEN** startup is stopping the confirmed holder or starting the selected panel
- **THEN** no hint claims setup keeps running after the tab closes, including after reloading the progress page

#### Scenario: Startup is running
- **WHEN** startup is checking, installing dependencies or starting the panel
- **THEN** the dialog shows its title, message and log with no footer hint

#### Scenario: Startup failed
- **WHEN** startup fails
- **THEN** the footer says to fix the reported problem and choose Retry
