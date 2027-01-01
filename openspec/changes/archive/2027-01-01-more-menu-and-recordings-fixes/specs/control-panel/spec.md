## MODIFIED Requirements

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL show More before its console tabs. Its More menu SHALL list available console visibility choices in Panels, a separator when there are any, then Rebuild and Restart. Restart SHALL stay listed and available when it is not needed, as Rebuild does. Unavailable actions SHALL be disabled with a reason. Hover text SHALL only give a reason. Restart SHALL be disabled while an app has started, and Rebuild SHALL be disabled while an app starts, runs or stops or a Rebuild runs.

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
- **THEN** Restart is available with no hover text, and choosing it restarts the panel

#### Scenario: Rebuild available
- **WHEN** nothing blocks Rebuild and the person rests the pointer on it in More
- **THEN** no hover text shows

#### Scenario: Reason to restart
- **WHEN** the panel's code changed and nothing blocks Restart
- **THEN** Restart's hover text is Panel code changed

#### Scenario: A launch still starting
- **WHEN** an app's launch has not reached running, or is stopping, and the person opens More
- **THEN** Restart is available and choosing it stops that launch cleanly and restarts the panel, while Rebuild is disabled with the reason Stop the running app first
