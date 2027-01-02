# Spec delta

## ADDED Requirements

### Requirement: The UI Kit provides swatches and option tiles

The UI Kit SHALL provide Swatches (round color chips, one picked with a ring, each with a label) and OptionTiles (cards with a slowly turning 3D model, a name and a caption; the picked one has a ring and a check). Each SHALL be a React component exported through `@app/ui-components`, draw in the Default, Accent, Glass and Hardware themes, and appear in the UI Kit showcase.

#### Scenario: Picking a tile
- **WHEN** a tile is pressed
- **THEN** it gets the ring and the check and the others lose them

### Requirement: The UI Kit provides a step bar and a stepper

The UI Kit SHALL provide StepBar (numbered steps; done steps show a check and go back when pressed; steps not reached stay disabled) and Stepper (minus, number and plus within a range), as React components exported through `@app/ui-components`, in all four themes and in the showcase.

#### Scenario: A step not reached
- **WHEN** a step bar has reached step 2 of 4 and step 4 is pressed
- **THEN** nothing changes and step 4 stays disabled

#### Scenario: A stepper at its end
- **WHEN** a stepper holds its maximum and plus is pressed
- **THEN** its value stays at the maximum

### Requirement: A control's title can sit above it

A control SHALL offer a title-above layout in which its title sits above its left edge and its value on the right.

#### Scenario: Title above
- **WHEN** a swatches control is drawn with the title-above option
- **THEN** its title is left-aligned above the well and its status is right-aligned on the same line

### Requirement: The Control base draws a highlight ring

Any kit control SHALL be able to show a ring around its body, which the Voice Assistant uses to mark a control it set.

#### Scenario: The ring hugs the body
- **WHEN** a control is highlighted
- **THEN** the ring surrounds its body and not its title or status line
