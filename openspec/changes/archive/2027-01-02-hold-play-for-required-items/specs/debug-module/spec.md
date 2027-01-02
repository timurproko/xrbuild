## MODIFIED Requirements

### Requirement: Prerequisites row buttons are the setup button

Every button in a Debug Test's Prerequisites rows SHALL be the setup button the Hands page's layer Install uses. A row SHALL show its name on the left and, at the right, its button when it has one, then one state badge: Ready, its job's word while it runs, Failed with the reason under the row, or an amber Not ready, the amber of Asleep. Names SHALL carry no state, and rows SHALL keep one height, with badges lined up at the right edge and long names and details wrapping at 390 pixels.

#### Scenario: A row with Install
- **WHEN** Prerequisites shows the Packaging library row with its license and Install beside Ready rows
- **THEN** Install sits before its amber Not ready badge, every row has one height, and the badges' right edges line up

#### Scenario: A row waits for another
- **WHEN** Test app on the Quest waits for Test app package
- **THEN** it reads Not ready, with Needs Test app package first under its name

#### Scenario: A row's job runs or fails
- **WHEN** a row's job runs and then fails
- **THEN** its badge reads the job's word, such as Preparing, then Failed with the reason under the row, and Play stays disabled

#### Scenario: A narrow window
- **WHEN** the page is 390 pixels wide with the XR Build Dev row waiting for the Quest
- **THEN** its name and detail wrap and stay readable, and its badge stays at the right edge
