## ADDED Requirements

### Requirement: Built apps carry only the app launch names

The runtime SHALL read and write only the `app-` launch parameters and SHALL listen for preview projection only on the
`app-preview-projection` channel, so that a built app carries no other launch name. The panel SHALL write the earlier
names next to the `app-` names when it launches an app, so that an app still built with the previous SDK keeps working
from the panel.

#### Scenario: Built app script
- **WHEN** an app built with this runtime is packaged
- **THEN** its script holds no earlier launch parameter or channel name

#### Scenario: Older app launched from the panel
- **WHEN** the panel launches an app still built with the previous SDK
- **THEN** the app reads its camera, return and input settings from the earlier names the panel added

#### Scenario: Earlier headset start URL
- **WHEN** a headset opens a rebuilt page with a start URL installed by an earlier package
- **THEN** the page shows its Enter XR button instead of entering XR on its own
