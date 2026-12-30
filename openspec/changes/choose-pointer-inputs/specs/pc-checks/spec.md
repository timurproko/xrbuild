## MODIFIED Requirements

### Requirement: The live Pointer and Input test changes settings while the headset app runs

The Headset test Live Pointer and Input SHALL run Realistic models, Live Pointer and Live Input, each on a disposable Dev server copy over the cable. It SHALL change Pointer and Input only through the run's temporary settings, ask the wearer after each change and take a reading of the page's input counts and controller diagnostic. One report SHALL hold every answer and reading.

#### Scenario: Realistic models from three heights
- **WHEN** the Realistic models step runs with Controllers only and Realistic models
- **THEN** it asks whether the models are in the hands and their trigger and buttons move, and whether the dot is round and on top from waist, chest and eye height, recording model load state, dot hit and dot-to-aim with each answer

#### Scenario: Pointer changes without Stop
- **WHEN** the Live Pointer step runs
- **THEN** from both inputs in each Mode it turns the Controller switch off and on, sets Ray pointer's Mode to Hands, Controllers and None, sets Dot's Mode to Controllers, Hands, both and None, and changes the ray Colour and the dot Style, Scale and Colour while the app runs, asking after each whether it changed within about a second
- **AND** with Controllers alone in Ray pointer's Mode it asks whether a hand's dot presses a button when the wearer pinches, and with Hands alone in Dot's Mode whether a controller's ray shows without a dot

#### Scenario: Saved values after Stop
- **WHEN** the Live Pointer step stops its run
- **THEN** it reads back the saved Input, Controller models, controller ray, Hand ray and Pointer values, reports any that differ from those it launched with, and reports whether the run's temporary settings are gone

#### Scenario: Input changes without Stop
- **WHEN** the Live Input step runs from Controllers only with Realistic models
- **THEN** it adds Hands, then removes and adds back Controllers while the app runs, asking what the wearer sees and recording the hands and controllers counts after each answer

#### Scenario: A step selected by itself
- **WHEN** Live Input is selected before any other step
- **THEN** the test prepares its own copy and launch and runs only that step
