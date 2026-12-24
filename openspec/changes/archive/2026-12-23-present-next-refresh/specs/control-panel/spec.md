## ADDED Requirements

### Requirement: A run can carry host launch options for that run only

The panel's run call SHALL accept `presentNextRefresh` and `syncRender` booleans and pass them to the host as `--present-next-refresh` and `--frame-governor` for that run. A value that is not a boolean SHALL be refused, and no saved setting SHALL change.

#### Scenario: Sync off and the option on for one run
- **WHEN** a run is requested with `syncRender` false and `presentNextRefresh` true
- **THEN** the host starts with `--frame-governor=off` and `--present-next-refresh=on`, and the app's saved Sync render with tracking setting is unchanged

#### Scenario: A value that is not a boolean
- **WHEN** a run is requested with `presentNextRefresh` set to a string
- **THEN** the call is refused with a message naming the field
