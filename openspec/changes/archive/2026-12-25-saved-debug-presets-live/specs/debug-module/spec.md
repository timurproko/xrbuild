## ADDED Requirements

### Requirement: Saved presets reach a running app at once

While a managed app runs with its overlay on, a Debug library save that changes the cards of the presets the run shows SHALL reach the run without a restart, as the next run would show them. A save that leaves those cards as they are SHALL NOT replace the run's overlay. A run started with the overlay off SHALL stay off, and a save that would take the run past 64 cards SHALL leave its overlay as it was.

#### Scenario: Save preset while the app runs
- **GIVEN** an app runs with its overlay showing Performance
- **WHEN** a person removes Renderer on the Debug board and saves the board into Performance
- **THEN** the app's overlay shows Performance without Renderer within a second, with no restart

#### Scenario: Saves that leave the shown cards alone
- **GIVEN** an app runs with its overlay showing Performance
- **WHEN** a person saves Cameras, edits the board without saving it as a preset, or changes only the Overlay options
- **THEN** the app's overlay keeps its cards mounted

#### Scenario: Overlay off at launch
- **GIVEN** an app started with its overlay off
- **WHEN** a person saves a preset
- **THEN** the app shows no overlay

#### Scenario: Past the card limit
- **GIVEN** an app runs showing two presets with 64 cards between them
- **WHEN** a person saves one of them with one more card
- **THEN** the app keeps the overlay it shows and the panel log says why
