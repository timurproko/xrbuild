## MODIFIED Requirements

### Requirement: Each Debug test step shows its latest result
Each step in a Debug test's Tests list SHALL show, at its right, its own outcome in the newest saved or running result that reached it on the platform and app chosen in Run, whether it is selected or not, in the badge and words Results gives that outcome. A run SHALL save each step's own outcome. The labels SHALL come from the saved results, so they stay after switching tests or reloading, and SHALL go with a deleted result.

#### Scenario: Steps a run reached
- **WHEN** a run of All steps of App launch finished its five steps, steps 3 and 4 failed and step 5 passed
- **THEN** All steps shows Failed, steps 1, 2 and 5 show a green Done and steps 3 and 4 show Failed, with no label on a step it did not reach
- **AND** the labels stay when another step is selected, another test is chosen and chosen again, or the page is reloaded

#### Scenario: A reading no step takes
- **WHEN** a Headset VR and MR run got every answer right but no frame times
- **THEN** All steps shows Incomplete with a reason that starts `Frame times missing`, and each step that did its part shows Done

#### Scenario: A result saved before steps kept their own
- **WHEN** a saved run holds no outcome of its own for its steps
- **THEN** it labels All steps, or the one step it ran alone, and no other step

#### Scenario: A step run again
- **WHEN** a step was run on its own after an All steps run that reached it
- **THEN** that step shows the newer run's outcome

#### Scenario: A running test
- **WHEN** a test is running
- **THEN** All steps or the running step shows Running, and each step it finished shows its own outcome

#### Scenario: Another platform or app
- **WHEN** the platform or app chosen in Run differs from the one a result was taken on
- **THEN** that result labels no step, and the labels show that platform and app's own latest results, or none
- **AND** a result taken with an older XR Build version still labels its steps until a newer run or a deletion replaces it

#### Scenario: A deleted result
- **WHEN** the result behind a step's label is deleted
- **THEN** the step shows the next newest result that reached it, or no label

## ADDED Requirements

### Requirement: The Debug Test window shows its running state as a dot
A running Debug Test's window SHALL show its running state as the status dot a running app's row shows, on the window's top-right corner at that row's corner spacing, and not as a badge beside the step count. The dot SHALL have an accessible name and SHALL NOT meet the drag handle or the title. The window's large line SHALL say Running until the step gives its own instruction, question or wait.

#### Scenario: A test runs
- **WHEN** a test runs a step that shows no instruction of its own
- **THEN** the window shows the green dot named Running on its top-right corner, the step count alone under the title, and Running on its large line

#### Scenario: A blocked run
- **WHEN** the run waits on a recovery question
- **THEN** the dot takes the warning colour and is named Blocked, and the large line says what is wrong

#### Scenario: The Apps list
- **WHEN** an app runs
- **THEN** its row's dot looks and sits as before, drawn by the same design-system rules as the test window's

### Requirement: Tests badges sit where Results badges sit
The badges of a Debug test's Tests list SHALL keep a row's right space from the shared row token, as Results' badges do, so switching between Tests and Results keeps the first row's badge at the same right edge and height.

#### Scenario: Switching tabs
- **WHEN** a test with a saved result is shown in a wide or a narrow window and the person switches between Tests and Results
- **THEN** the first row's badge keeps its right edge and its top and bottom, and the tab panel does not move

### Requirement: A result's ZIP has one copy button
An opened Debug test result SHALL copy its ZIP with the result's own copy button, which a keyboard reaches and which stays in sight while the result is open; the ZIP's row SHALL keep only Show in Explorer. A run saved without a ZIP SHALL keep a copy button on each file.

#### Scenario: Opening a result
- **WHEN** a person opens a result that has a ZIP
- **THEN** the ZIP row shows Show in Explorer and no copy button, and the result's copy button stays in sight while it is open
