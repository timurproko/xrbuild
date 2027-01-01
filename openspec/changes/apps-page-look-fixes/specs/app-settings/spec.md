## MODIFIED Requirements

### Requirement: Apps group their settings into sections

Application's sections SHALL be General, holding the app's own settings that no declared section names and then its own library's, then each section declared in `appSettingSections`, in order, then each other app's library, then Controllers. Sections marked `subtab` SHALL instead be small tabs of the first section, after General. A section with no applicable controls SHALL be omitted. The panel reads `appSettingSections`; the app's runtime never receives it.

#### Scenario: Declared sections
- **WHEN** an app that consumes UI Kit declares a Layout setting and a Sound section holding its Music and Volume settings
- **THEN** Application shows General with Layout, Sound with Music and Volume, then UI Kit, and folded it shows them as the tabs General, Sound and UI Kit

#### Scenario: No declared sections
- **WHEN** an app declares settings and no `appSettingSections`
- **THEN** Application shows all of them under General

#### Scenario: An app that is its own library
- **WHEN** a library app that consumes its own library is selected
- **THEN** its library's parameters show in the first section, after the settings it declares itself, and folded there is one App tab and no tab named for the library
- **AND** a kept pick of the library's former tab opens the first tab
