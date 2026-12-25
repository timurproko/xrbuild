## MODIFIED Requirements

### Requirement: A check runs the app through the control panel

A check that runs an app SHALL find the control panel on `XRB_PANEL_PORT` or its usual ports, opening XR Build when none answers unless `--port` names one. Without `--app` it SHALL run the app the panel is running, else the one it ran last, else ask. It SHALL leave saved settings as it found them, name each step and say when to move a hand. An app whose Run platform is not Desktop SHALL run on Desktop, with its platform put back when the check ends.

#### Scenario: App from the panel

- **GIVEN** XR Build ran an app earlier and runs none now
- **WHEN** the person starts the hands check without `--app`
- **THEN** the check runs that app with its saved Run settings and logs which app ran and why

#### Scenario: Sync switched for one run only

- **WHEN** the sync check switches Sync render with tracking on, then off
- **THEN** it switches it for that run only and the app's saved setting is unchanged

#### Scenario: App whose Run platform is Headset

- **GIVEN** an app whose Run platform is Headset
- **WHEN** the person starts a check that runs it
- **THEN** the check saves Desktop as its Run platform, runs it, and saves Headset again when the check ends, whether it finished or stopped, and the log says both

#### Scenario: Platform chosen during the check

- **WHEN** someone chooses a Run platform in the panel while the check runs the app on Desktop
- **THEN** the check keeps that choice when it ends and its log says so

#### Scenario: Window closed during the check

- **WHEN** the person presses Ctrl+C or closes the window while the check runs the app on Desktop
- **THEN** the script saves the app's original Run platform before it ends

#### Scenario: Panel that refuses the switch

- **WHEN** the panel does not save Desktop as the app's Run platform
- **THEN** the check stops before it starts the app and its log gives the panel's answer

## ADDED Requirements

### Requirement: A stopped check keeps its reason in front

When a check stops, its window SHALL end with the reason and the log's path, and SHALL open Explorer with the log selected only after the person presses Enter. A finished check SHALL open Explorer with its files at once. An unattended run SHALL open nothing.

#### Scenario: Check that stops

- **WHEN** a check stops because hand tracking failed
- **THEN** the window's last lines give that reason and the log's path, and Explorer opens only once the person presses Enter

#### Scenario: Check that finishes

- **WHEN** a check finishes
- **THEN** Explorer opens at once with the log selected
