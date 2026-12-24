## ADDED Requirements

### Requirement: The Hands page reuses the shared parts

The Hands page SHALL draw its swatches, Retry and Use saved blocks, number rows with sliders, switches and tab strips with the shared `Swatch`, `Recovery`, `NumberSlider`, `Switch` and `Tabs`, and a layer picker or editor SHALL be the same component in the Hands page and the Apps Hands dialog.

#### Scenario: A failed save on the Hands page

- **WHEN** an adjustment fails to save
- **THEN** the Retry block is the shared `Recovery`, with Use saved shown only after a conflict

## MODIFIED Requirements

### Requirement: React building blocks draw the design system's markup

The panel's React building blocks SHALL draw the design system's finished markup, classes and data attributes, so a page looks and behaves the same whichever side draws it. The shared blocks live in `ui/react/design-system/` and take their variant, size and tone from typed unions.

#### Scenario: A block replaces enhanced markup

- **WHEN** a React block draws a select, number field, switch, range or tab strip
- **THEN** its markup matches what the enhancer would have produced for the same control

#### Scenario: Some areas still draw their own markup

- **WHEN** a later part has not yet moved an area
- **THEN** the plugin settings toggle and the More button, header rates, ask dialog and icon studio icons keep their own markup

#### Scenario: A primitive keeps the panel's DOM contract

- **WHEN** a React area draws a switch, badge, icon button or number slider
- **THEN** its DOM ids, classes and data attributes are those the stylesheet and the panel's scripts already use
