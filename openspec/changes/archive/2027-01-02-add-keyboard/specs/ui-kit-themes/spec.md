# Spec delta

## ADDED Requirements

### Requirement: The UI Kit provides an on-screen keyboard

The UI Kit SHALL provide a Keyboard control, in the runtime and as a React component, with QWERTY letters, shift, backspace, 123 for digits and symbols, comma, space, period and Done. It SHALL be drawn from the kit's own parts in the Default, Accent, Glass and Hardware themes, and the UI Kit showcase SHALL show one.

#### Scenario: Every theme draws it
- **WHEN** the keyboard is drawn in the Default, Accent, Glass and Hardware themes
- **THEN** it shows the same keys in the same places, tilted toward the person

### Requirement: The keyboard shows in a headset while a text field has the focus

The keyboard SHALL show while a text field has the focus in a headset session and hide when the field is left. It SHALL never show on a desktop, unless the app asks it to show whenever a field has the focus.

#### Scenario: Desktop
- **WHEN** a text field is focused on a desktop
- **THEN** the keyboard is not shown

#### Scenario: Headset
- **WHEN** a text field is focused in a headset session and then left
- **THEN** the keyboard shows and then hides

### Requirement: A poke or a ray types on the keyboard

A hand poke or a controller ray on a key SHALL type it into the focused field, and Done SHALL leave the field.

#### Scenario: A poke and a ray
- **WHEN** a hand pokes a letter and a controller ray presses another, then presses Done
- **THEN** both letters are in the field, with the sources hand and controller, and the field loses focus
