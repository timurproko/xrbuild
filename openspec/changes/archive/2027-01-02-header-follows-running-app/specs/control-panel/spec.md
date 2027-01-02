## ADDED Requirements

### Requirement: Header run controls follow the running app

While an app runs, the Apps header's Stop, Pause, capture and status SHALL belong to that app and act on it, whichever app, tab or nothing is selected; when nothing runs they SHALL belong to the selected app. Stop's tooltip and the status tooltip SHALL name the running app, without adding header text. Stop SHALL stay disabled while the app launches and SHALL be enabled once it runs. A selected app's Start blocker SHALL disable only its own Start while nothing runs, never the running app's Stop.

#### Scenario: Another app is selected while one runs
- **WHEN** UI Kit runs and Voice Assistant is selected, on any of its tabs
- **THEN** the header shows an enabled Stop with the tooltip Stop UI Kit, an enabled Pause, the capture button and UI Kit's status, and the green dot stays on UI Kit in the list

#### Scenario: Stop from another app
- **WHEN** the person presses Stop with another app selected
- **THEN** the running app stops, the selection stays where it is, and the header shows the selected app's Start with its own blocker if it has one

#### Scenario: The running app is launching
- **WHEN** an app launches while another app is selected
- **THEN** its Stop stays disabled until the app runs
