## MODIFIED Requirements

### Requirement: React building blocks draw the design system's markup

The panel's React building blocks SHALL draw the design system's finished markup, classes and data attributes, so a page looks and behaves the same whichever side draws it. The shared blocks live in `ui/react/design-system/` and take their variant, size and tone from typed unions.

#### Scenario: A block replaces enhanced markup

- **WHEN** a React block draws a select, number field, switch, range or tab strip
- **THEN** its markup matches what the enhancer would have produced for the same control

#### Scenario: Some areas still draw their own markup

- **WHEN** a later part has not yet moved an area
- **THEN** the Hands page, the plugin settings toggle and the status bar, header rates, ask dialog and icon studio icons keep their own markup

#### Scenario: A primitive keeps the panel's DOM contract

- **WHEN** a React area draws a switch, badge, icon button or number slider
- **THEN** its DOM ids, classes and data attributes are those the stylesheet and the panel's scripts already use

## ADDED Requirements

### Requirement: Primitives stay below features

The `ui/react/design-system/` folder SHALL NOT import a store, a feature, a controller or a page module.

#### Scenario: A primitive imports a store
- **WHEN** a file in `ui/react/design-system/` imports a store, feature, controller or page module
- **THEN** the design-system boundary test fails naming the file, line and target

### Requirement: The design gallery shows every primitive state

The Design gallery SHALL include, for each design-system primitive, a case for each of its variants, sizes and states, and SHALL draw its sidebar lists and the publisher account row from the panel's own React components, not string copies.

#### Scenario: Open the primitives
- **WHEN** the person opens the React blocks case in `/design`
- **THEN** every primitive's variants, sizes and states are listed and work
