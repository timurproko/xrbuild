## RENAMED Requirements

- FROM: `### Requirement: Firefox preview screenshots`
- TO: `### Requirement: Browser preview screenshots in any browser`

## MODIFIED Requirements

### Requirement: Browser preview screenshots in any browser

The camera SHALL capture a Browser preview in whichever browser the panel is open in. The panel SHALL tell the browser's engine, Chromium or Firefox's Gecko, from its program files and never from its name. The panel SHALL keep the browser process it started, so Stop closes the preview window. When a preview cannot be captured, the camera SHALL show a message that says why and asks to stop and start the preview again.

#### Scenario: Capture a Firefox preview
- **WHEN** the person presses the camera while an app runs in a Firefox preview
- **THEN** a Browser tile appears with the app page as its picture

#### Scenario: Capture in a Firefox-based browser of another name
- **WHEN** the person opens the panel in LibreWolf, starts an app on Browser and presses the camera
- **THEN** the preview opens in LibreWolf and a Browser tile appears with the app page as its picture

#### Scenario: Capture in a Chromium-based browser
- **WHEN** the person presses the camera while an app runs in a Chrome preview
- **THEN** a Browser tile appears with the app page as its picture

#### Scenario: Firefox refuses the capture
- **WHEN** another program already holds the preview's remote session and the person presses the camera
- **THEN** a message says another program holds it and asks to stop and start the preview again

### Requirement: Run bar camera while an app runs

The Screenshots camera SHALL stay in the Apps run bar on every painted frame after Start and while an app launches and runs, through each Headset stage, and SHALL turn on there when the app can be captured. Its icon SHALL be drawn at 90% of the run bar icon size.

#### Scenario: Camera after Start
- **WHEN** the person starts an app on Browser
- **THEN** the camera stays in the run bar and turns on

#### Scenario: Camera through a Headset launch
- **WHEN** a Headset run goes from Launching to Running and the person takes the headset off and on again
- **THEN** the run bar shows the camera on every frame
