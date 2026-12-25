## MODIFIED Requirements

### Requirement: Headset Build requires a live publication

Headset Build SHALL require a live canonical HTTPS publication of the app, read from the publication status the panel already shows for Publish. Without one, Build SHALL be disabled with a short message in a warning-tone row in the Builds row style, with no button of its own, and the server SHALL refuse a direct Build request before any job starts, without publishing automatically or accepting a caller-provided launch URL. With one, Build SHALL package the launcher for that URL.

#### Scenario: Not published
- **WHEN** the app has no live publication at its selected route
- **THEN** Build is disabled and a yellow warning row reads "Publish this app before building for Headset." with no Go to Publish button, and no job starts

#### Scenario: Published
- **WHEN** the app's selected HTTPS route is live
- **THEN** no publication warning is shown and Build is available subject to existing toolchain, signing and job checks
- **AND** the package opens whatever is live at that URL, with no check that it matches the local source

#### Scenario: Request bypasses the page
- **WHEN** a Build request for an unpublished app reaches the server directly
- **THEN** it is refused with 409 before any job starts and the project is not rewritten

#### Scenario: Other platforms
- **WHEN** an app is built for Desktop, Browser or Station
- **THEN** their Embed choice and publication behavior are unchanged

### Requirement: Headset Run offers Dev server and a connection choice

The Run tab SHALL show a status badge after the Headset tab, grey Disconnected or green Connected with the Quest's name in its tooltip, then Dev server as on Desktop and a WiFi checkbox on the right, saved on this PC, where off means cable. Run SHALL stay off, with the reason in its tooltip, while no Quest is ready. A reason that blocks finding or using any Quest SHALL also show under the Platform row. With Dev server on, the app SHALL run from source and a full reload SHALL open it in XR again.

#### Scenario: No Quest
- **WHEN** no authorized Quest is connected over the chosen connection
- **THEN** the status reads Disconnected and Run is off with the reason in its tooltip

#### Scenario: Quest not plugged in
- **WHEN** adb is installed and no Quest is plugged in
- **THEN** the Run tab shows no warning, only the status and Run's tooltip

#### Scenario: No adb installed
- **WHEN** Headset setup has installed no adb and its platform-tools step can install on this PC
- **THEN** the Run tab shows Install, a Prerequisite chip and a reason saying XR Build finds a Quest with its own adb under the Platform row

#### Scenario: Install adb from the Run tab
- **WHEN** the person presses Install and accepts the Android SDK license
- **THEN** Headset setup's platform-tools step installs in the setup progress dialog, the prerequisite goes away and the Quest shows without a restart

#### Scenario: No adb and no installable step
- **WHEN** Headset setup has installed no adb and its platform-tools step cannot install on this PC
- **THEN** a warning under the Platform row says XR Build finds a Quest with its own adb and names where to install Android platform-tools

#### Scenario: USB debugging not allowed
- **WHEN** a Quest on the cable lists as unauthorized
- **THEN** the warning asks to allow USB debugging in the headset, and a cable run is refused with that reason

#### Scenario: Dev server
- **WHEN** Dev server is on and the person edits the app's source
- **THEN** the Quest shows the change live, and a full reload opens the page in XR again

#### Scenario: Wi-Fi
- **WHEN** the person checks WiFi with a Quest on the cable and presses Run
- **THEN** the panel switches the Quest to Wi-Fi, saves its address, and later runs reconnect without the cable
