## MODIFIED Requirements

### Requirement: A run can carry host launch options for that run only

The panel's run call SHALL accept `presentNextRefresh` and `syncRender` booleans and pass them to the host as `--present-next-refresh=on|off` and `--frame-governor=on|off` for that run. A run that names neither SHALL pass neither, so the host keeps its default present path and the saved setting. A value that is not a boolean SHALL be refused, and no saved setting SHALL change.

#### Scenario: Sync off and the option on for one run
- **WHEN** a run is requested with `syncRender` false and `presentNextRefresh` true
- **THEN** the host starts with `--frame-governor=off` and `--present-next-refresh=on`, and the app's saved Sync render with tracking setting is unchanged

#### Scenario: Sync off and the option off for one run
- **WHEN** a run is requested with `syncRender` false and `presentNextRefresh` false
- **THEN** the host starts with `--frame-governor=off` and `--present-next-refresh=off`, so it keeps the blocking Present for that run

#### Scenario: A run that names neither
- **WHEN** a run is requested without `presentNextRefresh` or `syncRender`
- **THEN** the host starts with neither option

#### Scenario: A value that is not a boolean
- **WHEN** a run is requested with `presentNextRefresh` set to a string
- **THEN** the call is refused with a message naming the field
