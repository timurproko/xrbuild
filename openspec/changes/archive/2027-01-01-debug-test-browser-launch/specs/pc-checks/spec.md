## ADDED Requirements

### Requirement: Debug tests open Browser launches in the browser that pressed Start

A Debug test's Browser launches SHALL open in the browser program that sent the test's Start, as Play opens in the browser that pressed Play. The panel SHALL read that program while the Start request is still open and SHALL NOT read it from the test's own requests, which come from XR Build's own process.

#### Scenario: App launch on Browser

- **GIVEN** the panel is open in Chrome
- **WHEN** the person starts App launch on Browser in Debug Tests
- **THEN** Open app opens the app in a Chrome window, and no launch starts XR Build's own process

#### Scenario: Start from a program that is not a browser

- **WHEN** a program that is not a browser starts App launch on Browser
- **THEN** Open app fails with that program's name, saying it is not a browser and nothing was started
