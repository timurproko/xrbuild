## ADDED Requirements

### Requirement: The panel's React controls are design-system primitives

The control panel SHALL draw its React controls from the primitives in `ui/react/design-system/`: Button, IconButton, Icon, Input, Select, Checkbox, Radio, Switch, NumberInput, Slider, NumberSlider, ColorField, Badge, Separator, Tooltip and Text. Each SHALL draw the markup, classes and data attributes the design system already styles and take its variant, size and tone from a typed union.

#### Scenario: A primitive keeps the panel's DOM contract
- **WHEN** a React area draws a switch, badge, icon button or number slider
- **THEN** its DOM ids, classes and data attributes are those the stylesheet and the panel's scripts already use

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
