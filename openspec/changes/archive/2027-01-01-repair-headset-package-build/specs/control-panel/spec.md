## ADDED Requirements

### Requirement: Saved settings guard during browser Build

A browser Build SHALL compare the saved project settings before and after the build independently of the admitted Run settings. An actual saved edit SHALL prevent recording a successful build.

#### Scenario: Run settings differ from saved app
- **WHEN** a Headset Build uses Run settings different from the saved app and the saved app settings do not change during the build
- **THEN** the browser build succeeds and records the admitted inputs

#### Scenario: Saved settings change while building
- **WHEN** a saved project setting changes during the browser build
- **THEN** the build fails rather than recording a successful receipt

### Requirement: Headset toolchain installs are not workspace packages

The workspace package graph SHALL exclude the headset toolchain installation subtree while continuing to detect changes to actual workspace packages.

#### Scenario: Packaging library installation
- **WHEN** a Packaging library install adds its own package manifest under the headset toolchains folder
- **THEN** the next Headset Build does not require Rebuild on account of that install
