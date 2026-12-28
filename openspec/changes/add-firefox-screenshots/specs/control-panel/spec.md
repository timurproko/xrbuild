# Spec Delta

## ADDED Requirements

### Requirement: Firefox preview screenshots

The camera SHALL capture a Browser preview running in Firefox, as it does in Chrome and Edge. The panel SHALL keep the Firefox process it started, so Stop closes the preview window. When Firefox cannot be captured, the camera SHALL show a message that says why and asks to stop and start the preview again.

#### Scenario: Capture a Firefox preview
- **WHEN** the person presses the camera while an app runs in a Firefox preview
- **THEN** a Browser tile appears with the app page as its picture

#### Scenario: Firefox refuses the capture
- **WHEN** another program already holds the preview's remote session and the person presses the camera
- **THEN** a message says another program holds it and asks to stop and start the preview again

### Requirement: Run bar camera while an app runs

The Screenshots camera SHALL stay in the Apps run bar after Start and while an app runs, and SHALL turn on there when the app can be captured.

#### Scenario: Camera after Start
- **WHEN** the person starts an app on Browser
- **THEN** the camera stays in the run bar and turns on
