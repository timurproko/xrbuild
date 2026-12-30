## MODIFIED Requirements

### Requirement: The installed-package check captures the installed Windows host

The installed-package check SHALL launch the selected packaged executable directly with its frozen configuration, without the control panel or changes by the script to app settings or cache. It SHALL wait up to six minutes for hand frames, then prompt for hand motion and record hand status. The standard report SHALL identify the executable and include only the installed host log attributable to that launch, in either supported storage layout.

#### Scenario: An installed package runs with its existing cache

- **GIVEN** a selected Windows package executable with a neighboring `app.json` and an existing hand engine cache
- **WHEN** the person starts `installed-package` and hand frames begin
- **THEN** the check runs that executable without using the panel or resetting the cache
- **AND** the check prompts the person to move a hand, records the hand status, and writes the executable identity and fresh `host.log` in one report

#### Scenario: Startup fails and an earlier host log remains

- **GIVEN** the installed data folder holds a `host.log` from a previous launch
- **WHEN** the new child exits before it produces an attributable host log
- **THEN** the report gives the failure and any new diagnostics without presenting the earlier log as evidence

#### Scenario: Tracking fails during startup

- **WHEN** the selected executable writes its startup log but the tracker fails before reporting hand frames
- **THEN** the report includes the tracker failure and the current host log, without claiming hand tracking ran

#### Scenario: Assigned domain

- **WHEN** an installed package has a frozen assigned domain
- **THEN** the report captures only the attributable log under its LocalLow domain and package ID
