## ADDED Requirements

### Requirement: The live Pointer and Input tests judge each answer from its question's readings

Live Pointer and Realistic models and Live Input SHALL judge each answer using only the readings taken while its question was open. A contradiction SHALL fail the affected step and run. An answer that lacks the evidence needed to judge it SHALL leave the affected step and run incomplete unless another finding fails the run.

#### Scenario: An answer agrees with its window
- **WHEN** a controller and its dot are seen while asked about them but the wearer puts the controller down before answering on the PC
- **THEN** the answer is confirmed by that question's readings and not contradicted by the controller's later state

#### Scenario: Readings contradict an answer
- **WHEN** a Yes or No answer claims an outcome its question's readings contradict
- **THEN** the report marks that answer WRONG and the affected step and run fail

#### Scenario: Evidence is missing
- **WHEN** the page does not provide the reading needed for an answer, even if a different question recorded it
- **THEN** that answer is unconfirmed and the affected step and run are incomplete, not failed on that answer

#### Scenario: The wearer is asked a question
- **WHEN** Live Pointer, Realistic models or Live Input shows a question
- **THEN** it asks briefly with Yes for the expected outcome and No for its opposite, offering Other only if a real outcome fits neither and the page cannot read it

#### Scenario: All steps start with prerequisites ready
- **WHEN** either test runs All steps
- **THEN** its full run fits within five minutes from Play through the result, without a measuring hold after an answer

## MODIFIED Requirements

### Requirement: The live Pointer and Input test changes settings while the headset app runs

The Headset tests Live Pointer and Realistic models and Live Input SHALL run each step on a disposable Dev server copy over the cable. They SHALL change Pointer and Input only through the run's temporary settings, ask the wearer after each change and read the page's input counts and controller diagnostic from each question until its answer, keeping what the page showed in that window. One report per test SHALL hold every answer and reading.

#### Scenario: Realistic models from three heights
- **WHEN** the Realistic models step runs with Controllers only and Realistic models
- **THEN** it asks whether the models are in the hands and their trigger and buttons move, and whether the dot is round and on top from waist, chest and eye height, recording model load state, dot hit and dot-to-aim while each question is open

#### Scenario: Pointer changes without Stop
- **WHEN** the Live Pointer step runs
- **THEN** it turns the Controller switch off and on, sets Ray pointer's Mode to Controllers, Hands, both and None, changes the ray Colour, sets Dot's Mode to Controllers, Hands and None, and changes the dot Style, Scale and Colour while the app runs, asking after each whether the change is visible

#### Scenario: Saved values after Stop
- **WHEN** the Live Pointer step stops its run
- **THEN** it reads back the saved Input, Controller models, controller ray, Hand ray and Pointer values, reports any that differ from those it launched with, and reports whether the run's temporary settings are gone

#### Scenario: Input changes without Stop
- **WHEN** the Live Input step runs from Controllers only with Realistic models
- **THEN** it adds Hands, then removes and adds back Controllers while the app runs, asking what the wearer sees and recording the hands and controllers counts while each question is open

#### Scenario: A step selected by itself
- **WHEN** Live Input is selected before any other step
- **THEN** the test prepares its own copy and launch and runs only that step

#### Scenario: All steps of Realistic models and Live Input
- **WHEN** All steps of Realistic models and Live Input runs
- **THEN** it runs Realistic models, then Live Input, each on its own run, and asks none of Live Pointer's questions

### Requirement: Live Pointer checks the dot on the tip of each ray

Live Pointer SHALL ask, once for a hand ray and once for a controller ray, whether the dot is on the tip of the ray after the wearer points at a button and leans back about 30 cm, with Yes and No answers and Other if the wearer sees different positions in each eye. Each reading of the page's controller diagnostic SHALL give the dot's drawn distance from its ray's tip beside its distance from the aim.

#### Scenario: Asked for a hand ray and a controller ray
- **WHEN** the Live Pointer step runs
- **THEN** it asks whether the dot is on the tip right after it asks about the hands' rays, and again right after the wearer picks up the controllers and points at a button

#### Scenario: A dot drawn away from its ray's tip
- **WHEN** the page draws the dot more than 5 mm from its ray's tip
- **THEN** the log line for that answer gives the drawn distance in mm and marks it wrong, even when the dot's distance from the aim reads 0 mm

#### Scenario: A hand ray with the controllers put down
- **WHEN** no controller has a ray and a hand's ray is on
- **THEN** the controller diagnostic reads the dot of that hand's ray
