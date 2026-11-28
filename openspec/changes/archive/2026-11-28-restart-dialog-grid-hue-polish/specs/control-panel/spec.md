# Spec Delta

## MODIFIED Requirements

### Requirement: Maintenance progress logs support copying

Every shared log-bearing maintenance progress dialog SHALL offer the existing Jobs-style Copy job log button at the log box's top right whenever the log box is shown, in running and failed states and in successful states that show output. Copy SHALL use the complete currently available job log rather than only the visible tail. When a finished job shows only its summary and hides the log box, the copy action SHALL be hidden too.

#### Scenario: Running or failed maintenance

- **WHEN** a Rebuild, Update or prerequisite progress dialog displays output during work or after failure
- **THEN** its top-right copy action copies all available log lines with the existing clipboard feedback behavior

#### Scenario: Finished Update summary

- **WHEN** an Update finishes and the dialog shows its repository summary without the log box
- **THEN** no copy action is shown

#### Scenario: Job cannot start or clipboard unavailable

- **WHEN** no job was created or clipboard access fails
- **THEN** copying handles the available diagnostic text or clipboard failure without closing the dialog or hiding its failure information

## ADDED Requirements

### Requirement: Maintenance progress dialog actions

The maintenance progress dialog SHALL NOT offer View job. When a finished job needs a restart, the actions SHALL be Restart as the primary action and Close as a secondary action. Otherwise Close SHALL be the primary action, with Retry beside it where recovery applies.

#### Scenario: Update needs a restart

- **WHEN** an Update finishes and reports that a restart is needed
- **THEN** the dialog shows exactly Restart (primary) and Close (secondary), plus the Autoclose toggle

### Requirement: Analytics empty note

The Analytics card SHALL show "No data yet." when it has nothing to display, matching the Jobs empty note.

#### Scenario: Project without analytics

- **WHEN** a selected project has no analytics data
- **THEN** the Analytics card shows "No data yet."
