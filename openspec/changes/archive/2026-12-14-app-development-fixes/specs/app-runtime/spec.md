## ADDED Requirements

### Requirement: Mouse buttons are app input

The runtime SHALL keep the browser context menu off the app page in every run, press and release interaction targets
with the left mouse button only, and report each mouse button press and release over the app to listeners by button
name, including buttons pressed or released while another is held.

#### Scenario: A right click reaches the app without a context menu

- **WHEN** the user right-clicks over a running app
- **THEN** no context menu opens and `onMouseButton` listeners hear a right `down` and then a right `up`

#### Scenario: Right and middle buttons do not press UI

- **WHEN** the user presses the right or middle button over an interaction target
- **THEN** the target is neither pressed nor released

#### Scenario: Chorded buttons are reported

- **GIVEN** the left button is held
- **WHEN** the user presses and releases the right button
- **THEN** listeners hear right `down` and `up` with left still listed as held
