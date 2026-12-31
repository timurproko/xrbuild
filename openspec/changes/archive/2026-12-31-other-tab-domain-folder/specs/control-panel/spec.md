## MODIFIED Requirements

### Requirement: The shared data folder is a workspace setting

The panel SHALL retain the saved shared-folder configuration for legacy readers but SHALL NOT offer it as the setting for new Windows packages. The Other tab of the Desktop Runtime block SHALL instead expose the Domain, and App General SHALL NOT.

#### Scenario: Name saved
- **WHEN** a workspace has a previously saved shared folder name and a new Windows package is built
- **THEN** the saved configuration remains unchanged and the new package uses the domain its admitted Run values give, else its app's domain assignment

### Requirement: Labeled rows share one height

A labeled field row SHALL take the same height whatever control it holds, at every display scale, including fractional scales such as 125% and 150%: segmented tabs in a labeled field SHALL be as tall as an input or dropdown. Controls beside the app card's Platform tabs, such as the package mode pill, SHALL stay centred on the tabs.

#### Scenario: Build and Publish with two rows

- **GIVEN** Build shows Platform and the package title and version, and Publish shows Publisher and App slug, then Live and Next version
- **WHEN** the person switches between Build and Publish on Desktop, Station or Headset
- **THEN** the Build and Publish buttons sit at the same place in the card
- **AND** the Embedded pill's centre lines up with the Platform tabs' centre

#### Scenario: Build and Publish at a fractional display scale

- **GIVEN** the panel shows at a display scale of 125% or 150%, and neither tab lists builds or live publications under its button
- **WHEN** the person switches between Build and Publish
- **THEN** the second row, the button and the card's bottom edge stay at the same place, within a fraction of a screen pixel
- **AND** the Embedded pill's centre still lines up with the Platform tabs' centre

### Requirement: Short maintenance labels

Inline maintenance items SHALL read Rebuild and Update, each in its own colour while needed, with the full reason available on hover. Manual Restart SHALL appear only under More, never as an inline item. Progress dialog logs SHALL keep one fixed height while output streams in.

#### Scenario: Rebuild required

- **WHEN** the host must be rebuilt
- **THEN** the status bar's Rebuild shows in its colour and its hover text names why

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL show More before its console tabs. Its More menu SHALL list available console visibility choices in Panels, followed by a separator when there are panel choices, then Rebuild and Restart. Restart SHALL stay listed and available when it is not needed, as Rebuild does. Unavailable actions SHALL be disabled with a reason. Restart SHALL be disabled while an app has started, and Rebuild SHALL be disabled while an app starts, runs or stops or a Rebuild runs.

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

#### Scenario: Nothing needs a restart
- **WHEN** the panel is up to date, nothing blocks Restart and the person opens More on any panel page
- **THEN** Restart is available with the hover text Restart the panel, and choosing it restarts the panel

#### Scenario: A launch still starting
- **WHEN** an app's launch has not reached running, or is stopping, and the person opens More
- **THEN** Restart is available and choosing it stops that launch cleanly and restarts the panel, while Rebuild is disabled with the reason Stop the running app first

### Requirement: Restarts are quiet

No panel restart path (manual Restart from More, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away for a restart, one status-bar label reading `Restarting` SHALL appear at the bar's right end, and the page SHALL stay visible, scrollable and readable. A restart that would stop a started app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready and the label clears without an inline Restart badge
- **AND** the label uses the console labels’ text size, with a square spinner sized to one em

#### Scenario: Reloading takes the maintenance item's place
- **GIVEN** the status bar shows Update with its dot and label
- **WHEN** the panel restarts and the bar shows Restarting instead
- **THEN** the spinner is on the dot's centre line and the Restarting text ends where the Update label did
