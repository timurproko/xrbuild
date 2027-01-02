# Spec delta

## ADDED Requirements

### Requirement: The UI Kit provides a text field

The UI Kit SHALL provide a TextField control, in the runtime and as a React component exported through `@app/ui-components`, with one line or several, a title above its left edge, a placeholder and a hint line under the well. It SHALL draw with the same layout in the Default, Accent, Glass and Hardware themes, and the UI Kit showcase SHALL show one.

#### Scenario: One layout in every theme
- **WHEN** a field is drawn in the Default, Accent, Glass and Hardware themes
- **THEN** its title, well and hint sit in the same places in each

### Requirement: A text field shows its state

The hint SHALL read Required while an empty required field is not focused, Type or speak while it is focused, `Dictating · say "Done" to finish` while it is dictated into, or a red error. A focused field SHALL show a blinking caret and a focus ring, and a clear button while it holds text. Words still being heard SHALL be dimmer than final text until they are final.

#### Scenario: The Accent look
- **WHEN** a field is focused in the Accent theme
- **THEN** its well is black and the black well itself marks focus, and only an error draws a ring

### Requirement: A focused text field takes the desktop keyboard

On a desktop a focused field SHALL take the computer's keyboard: letters type, Backspace deletes, Tab or Enter moves to the next field, Shift+Enter adds a line to a field of several lines and Esc leaves. A field SHALL take no keys while it is not focused.

#### Scenario: Typing and moving on
- **WHEN** a field is focused and Ann is typed, then Enter is pressed
- **THEN** the field holds Ann, it loses focus and the next field has it

#### Scenario: Leaving
- **WHEN** a focused field has the keyboard and Esc is pressed
- **THEN** it loses focus and listens to no more keys
