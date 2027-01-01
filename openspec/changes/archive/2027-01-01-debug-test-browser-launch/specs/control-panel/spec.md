## ADDED Requirements

### Requirement: A Browser launch starts only a browser

The panel SHALL start a Browser launch only in a program it recognizes as a browser from its engine files beside the program or in its version folder. A launch asked for by any other program SHALL start nothing and SHALL be refused with that program's file name.

#### Scenario: Play from the panel page

- **WHEN** the person presses Play on Browser in the panel open in a Chromium or Gecko browser
- **THEN** the app opens in that browser as before

#### Scenario: A program that is not a browser asks

- **WHEN** a program that is not a browser asks the panel for a Browser launch
- **THEN** nothing starts and the refusal says that program asked for the Browser preview, but it is not a browser, so nothing was started
