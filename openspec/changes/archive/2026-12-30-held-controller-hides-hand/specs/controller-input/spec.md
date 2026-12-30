## ADDED Requirements

### Requirement: A held controller hides its side's hand

With Hands and Controllers both on, a side whose controller is a session input source SHALL be held: its hand SHALL not be drawn, have a ray, touch or pinch. A side SHALL be held from the first frame its controller is an input source until it has not been one for 250 ms. A controller that is only tracked SHALL hold nothing. With only one input on, nothing SHALL be hidden.

#### Scenario: Picking up a controller
- **WHEN** both inputs are on and a controller becomes its side's input source while the hand around it stays in `trackedSources`
- **THEN** that hand is not drawn, its ray and touch stop on that frame, the controller's ray and model show, and the other hand keeps working

#### Scenario: One press acts once
- **WHEN** a held controller's trigger clicks a Button while the hand around it pinches with its ray on the same Button
- **THEN** the Button clicks once, with source `controller`

#### Scenario: Putting a controller down
- **WHEN** a held controller stops being an input source and its side's hand becomes the input source
- **THEN** the hand comes back once the controller has not been an input source for 250 ms, and a switch back within that time keeps the hand hidden

#### Scenario: A controller lying down
- **WHEN** a controller is only in `trackedSources` and its side's hand is the input source
- **THEN** the hand is drawn and works

#### Scenario: Hands only
- **WHEN** Controllers is off and a controller is its side's input source with the hand around it tracked
- **THEN** that hand is still drawn and works
