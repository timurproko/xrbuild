## MODIFIED Requirements

### Requirement: Consuming project settings show one conditional library tab

The separate Application card SHALL group parameters by each library that the current project consumes and that exposes parameters, including a library app consuming itself. Each library another app provides SHALL be one section of Application, which becomes one of its tabs when Application is collapsed; a library app's own library SHALL show under App. There SHALL NOT be a library or UI Kit tab in Runtime. Controls SHALL retain their existing conditions, values and edit restrictions.

#### Scenario: Launcher settings
- **WHEN** Launcher is selected and Runtime shows General
- **THEN** Application's UI Kit group shows the existing Theme control and its applicable companion controls

#### Scenario: Library app shows its own settings
- **WHEN** UI Kit is selected
- **THEN** Application exposes the project's declared Theme under App, including its existing supported live behavior, and folded it shows the tabs App and AI

#### Scenario: Another app's library keeps its name
- **WHEN** an app that consumes UI Kit and is not UI Kit is selected
- **THEN** its UI Kit parameters show under UI Kit

#### Scenario: App with no exposed library parameters
- **WHEN** the current app exposes no library parameters
- **THEN** Application is still present but no library groups or duplicate tabs are rendered

#### Scenario: Existing surfaces remain unchanged
- **WHEN** the user switches between Run, Publish and Build
- **THEN** the same consuming project's applicable library controls are available without changing the workflow action or adding controls to an app that does not expose them

### Requirement: A library names its settings tab

A component library MAY declare `componentLibrary.label`, a non-blank text of at most 160 characters. Another app's App card SHALL title the library's section and tab with it, and with the library app's name when it is absent. The library app's own App card SHALL show the library's parameters under App. A blank label SHALL make the declaration invalid.

#### Scenario: Labelled library
- **WHEN** a library app named Voice Assistant declares the label Voice
- **THEN** its tab in a consuming app's App card reads Voice

#### Scenario: Unlabelled library
- **WHEN** a library declares no label
- **THEN** its tab reads the library app's name

#### Scenario: The library app itself
- **WHEN** the library app is selected
- **THEN** its library's parameters show under App, and no tab reads the library's label or name

## ADDED Requirements

### Requirement: A dropdown's own colour follows it

A colour parameter declared right after a single-choice parameter, with a condition naming only that choice, SHALL be drawn as a swatch right after that dropdown, inside its field with the gap Pointer's Mode swatch has, and with no label or column of its own. Its error SHALL show as the field's error. Any other colour parameter SHALL keep its own labelled field.

#### Scenario: UI Kit's Accent colour
- **WHEN** UI Kit or an app consuming its Theme and Color shows Theme set to Accent
- **THEN** the Color swatch sits right after the Theme dropdown, with no Color label, and a screen reader names it Choose color

#### Scenario: Another theme
- **WHEN** Theme is set to a theme other than Accent
- **THEN** no swatch shows and the Theme dropdown fills its field
