# Spec Delta

## ADDED Requirements

### Requirement: A shortcut toggles the debug overlay in any hosted app

The host SHALL match the configured debug shortcut in every app that has a debug preset, regardless of the app's input methods, SHALL NOT pass that combination to the page, and SHALL toggle the overlay. The overlay SHALL start hidden.

#### Scenario: Hand-only app
- **WHEN** an app without Keyboard input runs with a debug preset and the shortcut is pressed
- **THEN** the overlay appears, and pressing it again hides it

#### Scenario: Keys do not reach the app
- **WHEN** the shortcut is pressed in an app that listens for the same keys
- **THEN** the app receives no key event for that combination

#### Scenario: App without debug
- **WHEN** an app's debug preset is None
- **THEN** the shortcut is not intercepted and no overlay code is loaded

#### Scenario: Invalid shortcut
- **WHEN** a person records Escape or a key without Ctrl or Alt that is not a function key
- **THEN** the setting is rejected with a reason and the previous shortcut stays

### Requirement: The overlay shows the app's preset as a read-only docked sheet

The overlay SHALL show the cards of the app's resolved preset in board order, docked at the preset's position with its opacity and size. It SHALL NOT intercept pointer or hand input, and SHALL watch debug topics only while visible.

#### Scenario: Same cards as the board
- **WHEN** a preset lists frame then cameras and the overlay is shown
- **THEN** the overlay shows the frame card then the cameras card with live values

#### Scenario: Input passes through
- **WHEN** the overlay is visible and a hand or pointer acts on a control beneath a card
- **THEN** the app's control responds as if the overlay were hidden

#### Scenario: Hidden overlay costs nothing
- **WHEN** the overlay has never been shown, or is hidden and no other client watches
- **THEN** the card library is not loaded or no debug data is sent

#### Scenario: 3D display
- **WHEN** the overlay is shown while the display is in 3D
- **THEN** both eyes see the sheet at the same screen position, and switching to 2D shows one sheet

### Requirement: Presets carry overlay options

Each preset SHALL store overlay position, background opacity and size. The Debug page SHALL edit them and SHALL show the configured shortcut.

#### Scenario: Position per preset
- **WHEN** one preset is set to bottom and another to left
- **THEN** apps using each preset show the overlay at that preset's position on their next start

#### Scenario: Older preset
- **WHEN** a preset saved without overlay options is used
- **THEN** the overlay uses top, the default opacity and medium size

### Requirement: Packages carry the app's debug preset

A package SHALL include the card library and the debug preset the app resolves to when it is built, and the shortcut SHALL work in the package without the panel. A package of an app set to None SHALL contain no debug configuration and no card library files.

#### Scenario: Packaged app with a preset
- **WHEN** an app using Performance is packaged and run on a machine without the panel
- **THEN** the shortcut shows the Performance cards

#### Scenario: Packaged app set to None
- **WHEN** an app set to None is packaged
- **THEN** the package holds no debug files and the shortcut does nothing
