## ADDED Requirements

### Requirement: Headset Hands and Controllers reads the page while each question is open

The Headset test Hands and Controllers SHALL read the page from the moment each question shows until its answer, and
keep what it showed at any time then: the input counts, each hand's and controller's state, the controller models and
load states, whether a dot was on a control and the dot's distances. It SHALL hold nothing after an answer.

#### Scenario: Answered on the PC
- **WHEN** the wearer answers a question
- **THEN** the next question or Stop follows with no measuring step, and the reading keeps what the page showed while
  the question was open

### Requirement: Headset Hands and Controllers judges each answer by its question's readings

An answer saying a hand, a controller or a dot on a control was seen that its question's readings never showed SHALL be
WRONG and fail the run, as SHALL a ticked input never seen across its step. An answer whose readings miss what it says
SHALL be unconfirmed, never wrong, and leave the run incomplete. The page's controller diagnostic SHALL read the dot of
whichever controller's ray meets a control, so a dot answer is never wrong for the hand the wearer points with.

#### Scenario: Controller put down before the answer
- **WHEN** the right controller is active and its dot on a control while the wearer is asked about the ray and dot, and
  only tracked when they answer On target and Sharp on the PC
- **THEN** both answers read as seen, Controllers only reads as matching the ticks and the run passes

#### Scenario: Controller never active
- **WHEN** Controllers only runs and no controller is active while any of its questions shows
- **THEN** its ticks and each answer saying a controller or dot was seen read as WRONG and the run fails

#### Scenario: Pointing with the other controller
- **WHEN** the wearer holds both controllers and points at a button with the one the page lists second
- **THEN** the controller diagnostic reads that controller's dot on the control, and On target reads as seen

#### Scenario: No reading
- **WHEN** the page reports no input counts while a question is open
- **THEN** that answer reads as unconfirmed and the run is incomplete, not failed

#### Scenario: A report from before
- **WHEN** a report saved before these windows is read
- **THEN** each answer is judged from its one reading, and its readings show no window

## MODIFIED Requirements

### Requirement: The live Pointer and Input test changes settings while the headset app runs

The Headset test Live Pointer and Input SHALL run Realistic models, Live Pointer and Live Input, each on a disposable Dev server copy over the cable. It SHALL change Pointer and Input only through the run's temporary settings, ask the wearer after each change and read the page's input counts and controller diagnostic from the moment each question shows until its answer, keeping what the page showed at any time in that window. One report SHALL hold every answer and reading.

#### Scenario: Realistic models from three heights
- **WHEN** the Realistic models step runs with Controllers only and Realistic models
- **THEN** it asks whether the models are in the hands and their trigger and buttons move, and whether the dot is round and on top from waist, chest and eye height, recording model load state, dot hit and dot-to-aim while each question is open

#### Scenario: Pointer changes without Stop
- **WHEN** the Live Pointer step runs
- **THEN** it turns the Controller switch off and on, sets Ray pointer's Mode to Controllers, Hands, both and None, changes the ray Colour, sets Dot's Mode to Controllers, Hands and None, and changes the dot Style, Scale and Colour while the app runs, asking after each whether it changed within about a second

#### Scenario: Saved values after Stop
- **WHEN** the Live Pointer step stops its run
- **THEN** it reads back the saved Input, Controller models, controller ray, Hand ray and Pointer values, reports any that differ from those it launched with, and reports whether the run's temporary settings are gone

#### Scenario: Input changes without Stop
- **WHEN** the Live Input step runs from Controllers only with Realistic models
- **THEN** it adds Hands, then removes and adds back Controllers while the app runs, asking what the wearer sees and recording the hands and controllers counts while each question is open

#### Scenario: A step selected by itself
- **WHEN** Live Input is selected before any other step
- **THEN** the test prepares its own copy and launch and runs only that step
