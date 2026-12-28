## MODIFIED Requirements

### Requirement: One conditional App settings section

The Apps page SHALL show one Application card below compact or expanded Runtime. Only a valid non-empty declaration generates app-defined controls, in declaration order. App-owned bindings and exposed component controls stay in Application and outside Run presets. Bundled product sources remain read-only, with their settings editable through the app's managed working or live state.

#### Scenario: Switch between apps
- **WHEN** the person switches to an app with different, empty or absent settings declarations
- **THEN** Application stays available and shows only that app's applicable controls, with no inherited controls or empty feature subgroups
- **AND** if no controls apply, the card says “No app settings.”

#### Scenario: A component library named App
- **WHEN** the app declares controls and exposes parameters from a library named App
- **THEN** distinguishable groups share one Application card and the controls retain separate saved values

#### Scenario: Headset app
- **WHEN** Headset is the current Run platform and the app declares settings
- **THEN** its settings remain accessible in Application independently of the applicable Runtime tabs

#### Scenario: Read-only bundled app
- **WHEN** a person edits declared settings on an installed bundled app
- **THEN** an idle save uses a writable working copy and a live edit uses the active run's temporary settings, without changing bundled source files
