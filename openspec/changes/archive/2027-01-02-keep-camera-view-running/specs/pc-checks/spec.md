## MODIFIED Requirements

### Requirement: The cameraview check compares tracking with the camera view off and on

The `cameraview` check SHALL run the app with the camera view off, then on, for 60 s each in its own run, switching the view for that run only, and log each run's page fps, hand fps and each camera's frames a second from the last 30 s of its hand timeline. Its verdict SHALL say whether tracking fps with the view on is within 5% of off and whether each camera gives 57 to 63 frames a second in both. The check SHALL stop before the app starts when a build needs Rebuild.

#### Scenario: Camera view off and on in one session

- **WHEN** the person runs the cameraview check in Debug Tests
- **THEN** the app runs with the camera view off, then on, for 60 s each with no setting switched by hand, and the log gives page fps, hand fps and each camera's frames a second per run and a verdict on tracking fps and camera frames

#### Scenario: Cameras card open during the view off run

- **WHEN** host.log of the camera view off run says the host streamed the camera images
- **THEN** the log says a Cameras card showed them, so that run is not a reading with the view off, and to close the card and run the check again

#### Scenario: App with no camera input

- **WHEN** the panel refuses to switch the camera view because the app has no camera input
- **THEN** the log says the app has no camera view to switch and to run the check with an app whose hands come from the hand tracker

#### Scenario: Hand tracker needs Rebuild

- **WHEN** the panel reports that the hand tracker build is older than its source
- **THEN** the check stops at its second step, naming the changed file and saying to press Rebuild, and starts no app

#### Scenario: The host preflight request fails

- **WHEN** the Camera view check cannot read the panel's host build information
- **THEN** the check logs why the preflight request failed and continues with the existing builds
