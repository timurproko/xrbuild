## ADDED Requirements

### Requirement: A voice app may ask for the microphone on Browser

A Browser run of an app whose `componentLibraries` declares `bundled:voice-assistant` SHALL let the app's own origin ask for the microphone from the page that frames it, and the browser SHALL still ask the person. A Browser run of any other app SHALL NOT let it ask. Desktop and Browser SHALL decide this from the same declaration.

#### Scenario: A voice app asks
- **GIVEN** an app declaring Voice Assistant runs on Browser from its dev server
- **WHEN** it asks for the microphone
- **THEN** the browser asks the person, and once allowed the app hears the microphone

#### Scenario: Another app asks
- **GIVEN** an app without the declaration runs on Browser from its dev server
- **WHEN** it asks for the microphone
- **THEN** the browser refuses it without asking, even after the person allowed a voice app

### Requirement: Developer view shows the commands model as it changes

The developer view SHALL show the commands model's status at each change: loading with its percentage when known, ready with its device and load time, and failed with its reason.

#### Scenario: The model fails to load
- **GIVEN** the developer view shows the commands model loading
- **WHEN** the load fails
- **THEN** the view shows failed and why without anything else being done
