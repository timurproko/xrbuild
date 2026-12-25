## MODIFIED Requirements

### Requirement: Surface tools reflect existing runtime support

Headset Run SHALL start the app on a connected Quest, as the requirement on Headset Run describes. The lower Settings card SHALL appear on Run, Publish and Build and show only tools applicable to the current Run platform. Delivery-only fields SHALL remain in their workflow cards.

#### Scenario: Select a workflow surface
- **WHEN** the person opens Headset Run, Headset Build, native Debug-capable Settings or Publish
- **THEN** the panel respectively shows the Quest status and Connection switch, keeps launcher-only settings on Build, exposes supported Debug tools, or shows lower Settings alongside publication fields
- **AND** Browser/Desktop launch and target-specific Embedded behavior are not changed by moving the controls

## ADDED Requirements

### Requirement: Headset Run starts the app on a connected Quest

With Headset as the Run platform, Run SHALL open the app in XR on one authorized Meta Quest, over a USB cable or ADB over Wi-Fi, with no Publish or Build. The page SHALL reach the PC through `adb reverse` and carry the Headset Run values and controller bindings. Stop SHALL close the page and remove the routes.

#### Scenario: Run by cable
- **WHEN** a Quest is on the cable and the person presses Run on a Headset app
- **THEN** the app opens in XR on the Quest from its last build, with no package built or published

#### Scenario: Stop
- **WHEN** the person presses Stop
- **THEN** the page closes on the Quest, the reversed ports are removed and a dev server stops

### Requirement: Headset Run offers Dev server and a connection choice

The Run tab SHALL show the Quest's name or "No Quest connected" after the Headset tab, then a Cable / Wi-Fi switch saved on this PC, and Dev server as on Desktop. Run SHALL stay off, with the reason in its tooltip, while no Quest is ready. With Dev server on, the app SHALL run from source and a full reload SHALL open it in XR again.

#### Scenario: No Quest
- **WHEN** no authorized Quest is connected over the chosen connection
- **THEN** the status reads No Quest connected and Run is off with the reason in its tooltip

#### Scenario: Dev server
- **WHEN** Dev server is on and the person edits the app's source
- **THEN** the Quest shows the change live, and a full reload opens the page in XR again

#### Scenario: Wi-Fi
- **WHEN** the person chooses Wi-Fi with a Quest on the cable and presses Run
- **THEN** the panel switches the Quest to Wi-Fi, saves its address, and later runs reconnect without the cable

### Requirement: Headset setup pins Android platform-tools

Headset setup SHALL include a step that installs a pinned Android platform-tools release into the plugin's tools folder after the person accepts the Android SDK license. The panel SHALL run only that adb and SHALL NOT look for one on the PC's path.

#### Scenario: Install platform-tools
- **WHEN** the person accepts the license and installs the step
- **THEN** the pinned download's checksum is verified and installed, and the step reads ready
