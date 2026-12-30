## ADDED Requirements

### Requirement: New devices are approved for 24 hours after a build

A relay SHALL approve a new installed app on its own only while an approval window is open. Each build with AI on SHALL open the window for 24 hours. The person SHALL be able to close it at once with Stop now and open it again for 24 hours with Accept for 24 h. A published page SHALL always wait for approval.

#### Scenario: A build opens the window
- **WHEN** an app is built with AI on and a new installed app registers within 24 hours
- **THEN** it is approved without Allow

#### Scenario: The window has ended
- **WHEN** 24 hours have passed since the last build or Accept for 24 h, or the person chose Stop now
- **THEN** a new device waits with its code until it is allowed

### Requirement: An app has a device cap

The relay SHALL allow at most the set number of devices per app, 10 by default and editable. A new device past the cap SHALL wait even in an open window, and Allow SHALL be refused with guidance until a device is revoked or the cap is raised.

#### Scenario: The cap is reached
- **WHEN** an app has its cap of allowed devices and another registers during an open window
- **THEN** the new device waits and Allow on it is refused

### Requirement: Devices and apps have monthly token budgets

The relay SHALL count input and output tokens per device and per app by calendar month and SHALL refuse a call, with a message naming the budget, once the device or the app has used its budget. Both budgets SHALL be editable. A call already running is not cut off.

#### Scenario: A device uses its budget
- **WHEN** a device has used its monthly tokens and calls again in the same month
- **THEN** the call is refused and other devices of the app are still answered until the app budget is used

#### Scenario: A new month
- **WHEN** a new calendar month begins
- **THEN** the counts start from zero

## MODIFIED Requirements

### Requirement: Provisioning and limits are visible settings

AI Settings SHALL show relay settings with their current values and explanations: New devices (Stop now or Accept for 24 h, showing the hours left), Devices per app, Tokens per device a month and Tokens per app a month. The cloud view SHALL show a counted Devices tab when a configured relay has devices, with device, app, platform, monthly usage and status, and last-used information. Published pages always wait for approval. The relay SHALL keep no prompt, answer, key or private key.

#### Scenario: Revoke
- **WHEN** a device is revoked
- **THEN** its next call is refused

#### Scenario: Review device actions
- **WHEN** a person reviews an enrolled device
- **THEN** a waiting row offers a direct Allow and a Deny action, an allowed device offers Revoke, and a denied or revoked device offers Allow

#### Scenario: A device is waiting for approval
- **WHEN** a device is waiting and has a matching code
- **THEN** it appears before non-waiting devices, its row shows the code and the Devices tab displays a warning dot
