## MODIFIED Requirements

### Requirement: Contributions stay through a panel restart

When a panel restart reloads a page, the page SHALL draw each extension's last console tabs and run controls in their places, disabled, until the extension mounts again, and a console drawer open on one of those tabs SHALL stay on it, saying Refreshing, rather than fall back to Logs. Once the new panel's answer no longer names an extension, its remembered tabs and run controls SHALL go.

#### Scenario: Page reloaded by a restart
- **GIVEN** an extension shows a Recordings tab in the status bar and a Camera button in the run control
- **WHEN** a restart reloads the page and the new panel has not yet named its extensions
- **THEN** the Recordings tab and the Camera button show in the same places, disabled
- **AND** they work again once the extension has mounted

#### Scenario: Drawer open on a plugin tab
- **GIVEN** the console drawer shows the Recordings tab
- **WHEN** a restart reloads the page and the extension has not mounted yet
- **THEN** the drawer stays on Recordings, disabled and saying Refreshing, and does not show Logs

#### Scenario: Plugin removed by the update
- **WHEN** the new panel's answer no longer names an extension the page remembered
- **THEN** its remembered tab and run controls go

#### Scenario: An Update changes a server module
- **GIVEN** an extension contributes a status-bar tab and run control
- **WHEN** Update changes its executed server module and restart is pending
- **THEN** the old panel refuses the retired extension's operations while the page keeps its tab and run control disabled without saving the shortened list
- **AND** the replacement restores them when its extension mounts

#### Scenario: Restart fails
- **WHEN** the Update restart fails and the old panel no longer serves an extension
- **THEN** the page removes that retired extension's tab and controls
