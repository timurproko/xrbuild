## ADDED Requirements

### Requirement: Contributions stay through a panel restart

When a panel restart reloads a page, the page SHALL draw each extension's last console tabs and run controls in their places, disabled, until the extension mounts again. Once the new panel's answer no longer names an extension, its remembered tabs and run controls SHALL go.

#### Scenario: Page reloaded by a restart
- **GIVEN** an extension shows a Recordings tab in the status bar and a Camera button in the run control
- **WHEN** a restart reloads the page and the new panel has not yet named its extensions
- **THEN** the Recordings tab and the Camera button show in the same places, disabled
- **AND** they work again once the extension has mounted

#### Scenario: Plugin removed by the update
- **WHEN** the new panel's answer no longer names an extension the page remembered
- **THEN** its remembered tab and run controls go
