## ADDED Requirements

### Requirement: The Rebuild needed toast follows the status bar's Rebuild

The Rebuild needed toast of a Publish or Build locked until a rebuild SHALL appear only once the status bar shows Rebuild, never before it. When the bar starts showing Rebuild while the selected app is locked, the toast SHALL appear then.

#### Scenario: Saving a plugin setting that needs a rebuild
- **GIVEN** the selected app shows Build on the Plugins page and the person saves a plugin setting after which the host needs a rebuild
- **WHEN** the page learns a rebuild is needed before the status bar shows Rebuild
- **THEN** no Rebuild needed toast appears until the status bar shows Rebuild, and the toast appears once it does

#### Scenario: Rebuild hidden by a higher priority
- **GIVEN** Build is locked until a rebuild while the status bar shows Restart instead of Rebuild
- **WHEN** Restart is no longer needed and the bar shows Rebuild
- **THEN** the Rebuild needed toast appears after the bar shows Rebuild
