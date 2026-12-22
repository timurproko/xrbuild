## ADDED Requirements

### Requirement: Panel shutdown finishes requests already running

When the panel server closes for Quit, Restart or a test's teardown, it SHALL let changes it already admitted finish before it closes the services they use. It SHALL report closed only after every request handler already running has finished, even when the requesting page has disconnected. Each wait SHALL end at the panel's shutdown limit, after which shutdown continues and the panel log says what did not finish.

#### Scenario: A save outlives its page

- **GIVEN** a Run settings save is running and the page that sent it has disconnected
- **WHEN** the panel server closes
- **THEN** the save is written before the panel closes its services and before close reports the panel closed

#### Scenario: A request does not finish

- **GIVEN** a request is still running when the panel server closes
- **WHEN** the shutdown limit passes before the request finishes
- **THEN** shutdown continues without it and the panel log says that work in progress did not finish
