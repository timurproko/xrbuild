## MODIFIED Requirements

### Requirement: Headset Run offers Dev server and a connection choice

The Run tab SHALL show the Quest's name or "No Quest connected" after the Headset tab, then a Cable / Wi-Fi switch saved on this PC, and Dev server as on Desktop. Run SHALL stay off, with the reason in its tooltip, while no Quest is ready. A reason that blocks finding or using any Quest SHALL also show under the Platform row. With Dev server on, the app SHALL run from source and a full reload SHALL open it in XR again.

#### Scenario: No Quest
- **WHEN** no authorized Quest is connected over the chosen connection
- **THEN** the status reads No Quest connected and Run is off with the reason in its tooltip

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
- **WHEN** the person chooses Wi-Fi with a Quest on the cable and presses Run
- **THEN** the panel switches the Quest to Wi-Fi, saves its address, and later runs reconnect without the cable

### Requirement: Headset setup pins Android platform-tools

Headset setup SHALL include a step that installs a pinned Android platform-tools release into the plugin's tools folder after the person accepts the Android SDK license, from its Setup checklist or from the Run tab's Install. The panel SHALL run only that adb, or while that step has not run the adb in the Android SDK Headset setup installed, and SHALL NOT look for one on the PC's path or in another tool's folder.

#### Scenario: Install platform-tools
- **WHEN** the person accepts the license and installs the step
- **THEN** the pinned download's checksum is verified and installed, and the step reads ready

#### Scenario: Install refused without the license
- **WHEN** the Run tab's install is asked for without the accepted license, or after the step is installed
- **THEN** the panel refuses it and installs nothing

#### Scenario: Android SDK adb
- **WHEN** Headset setup installed its Android SDK but not the platform-tools step
- **THEN** the panel finds the Quest with the SDK's platform-tools adb, and uses the platform-tools step's adb once that is installed
