## MODIFIED Requirements

### Requirement: One conditional App settings section

The Apps page SHALL show one labelled App card below compact or expanded Settings, even without an app declaration. Only a valid non-empty declaration SHALL generate app-defined controls, in declaration order. App-owned bindings and exposed component controls SHALL be grouped within App and remain outside the Run preset. Read-only and live edit rules SHALL remain in effect.

#### Scenario: Switch between apps
- **WHEN** the person switches to an app with different, empty or absent settings declarations
- **THEN** App stays available and shows only that app's applicable controls, with no inherited controls or empty feature subgroups
- **AND** if no controls apply, the card says “No app settings.”

#### Scenario: A component library named App
- **WHEN** the app declares controls and exposes parameters from a library named App
- **THEN** distinguishable groups share one App card and the controls retain separate saved values

#### Scenario: Headset app
- **WHEN** Headset is the current Run platform and the app declares settings
- **THEN** the settings remain accessible in App independently of absent Render or other inapplicable tabs

#### Scenario: Read-only bundled app
- **WHEN** a read-only bundled app declares settings
- **THEN** the values are visible but locked, and saved and live writes are refused
