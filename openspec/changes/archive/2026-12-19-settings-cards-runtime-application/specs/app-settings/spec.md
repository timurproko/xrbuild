## ADDED Requirements

### Requirement: Apps group their settings into sections

Application's sections SHALL be General, holding the app's own settings that no declared section names, then each section the manifest declares in `appSettingSections`, in its order, then each library's parameters, then Controllers. A section with no applicable controls SHALL be omitted. The panel reads `appSettingSections`; the app's runtime never receives it.

#### Scenario: Declared sections
- **WHEN** an app that consumes UI Kit declares a Layout setting and a Sound section holding its Music and Volume settings
- **THEN** Application shows General with Layout, Sound with Music and Volume, then UI Kit, and folded it shows them as the tabs General, Sound and UI Kit

#### Scenario: No declared sections
- **WHEN** an app declares settings and no `appSettingSections`
- **THEN** Application shows all of them under General

### Requirement: App setting sections are validated

A manifest MAY declare at most 8 app setting sections. Each SHALL have only a plain-text label of 1 to 32 characters other than General, unique regardless of case, and the IDs of one or more declared settings, each in one section only. Manifest validation SHALL refuse any other list.

#### Scenario: Invalid sections
- **WHEN** a manifest's `appSettingSections` names an undeclared setting, repeats a setting or a label, or uses the label General
- **THEN** manifest validation refuses it with guidance and the stored manifest is unchanged

## MODIFIED Requirements

### Requirement: One conditional App settings section

The Apps page SHALL show one card titled Application below compact or expanded Runtime, even without an app declaration. Only a valid non-empty declaration SHALL generate app-defined controls, in declaration order. App-owned bindings and exposed component controls SHALL be grouped within Application and remain outside the Run preset. Read-only and live edit rules SHALL remain in effect.

#### Scenario: Switch between apps
- **WHEN** the person switches to an app with different, empty or absent settings declarations
- **THEN** Application stays available and shows only that app's applicable controls, with no inherited controls or empty feature subgroups
- **AND** if no controls apply, the card says “No app settings.”

#### Scenario: A component library named App
- **WHEN** the app declares controls and exposes parameters from a library named App
- **THEN** distinguishable groups share one Application card and the controls retain separate saved values

#### Scenario: Headset app
- **WHEN** Headset is the current Run platform and the app declares settings
- **THEN** the settings remain accessible in Application independently of absent Render or other inapplicable tabs

#### Scenario: Read-only bundled app
- **WHEN** a read-only bundled app declares settings
- **THEN** the values are visible but locked, and saved and live writes are refused

