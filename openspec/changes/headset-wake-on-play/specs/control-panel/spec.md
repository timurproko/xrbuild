## ADDED Requirements

### Requirement: Play wakes a sleeping headset before opening the app

Before opening the app, Play on a headset SHALL read the headset's power over adb without changing it. An awake or unreadable headset SHALL start as before with no added wait. A headset read as asleep or in standby SHALL be sent Meta's simulated put-on, read about once a second, and the app SHALL open once after it is awake. Run SHALL keep its ordinary starting status and show no new message. Stop while waiting SHALL open nothing.

#### Scenario: Sleeping headset

- **WHEN** a person presses Play and the headset reads as asleep, then awake
- **THEN** the app opens once, after the awake reading

#### Scenario: Awake or unreadable headset

- **WHEN** the headset reads as awake, or its power cannot be read
- **THEN** no put-on is sent and the app starts without waiting

#### Scenario: Stop while waiting

- **WHEN** a person presses Stop while Play waits for the headset
- **THEN** nothing opens and the proximity sensor is handed back

#### Scenario: XR Build Dev reload

- **WHEN** an XR Build Dev page reloads after the app opened
- **THEN** the headset is not woken again

### Requirement: The proximity sensor is handed back

Play SHALL hand the proximity sensor back to the headset once the app's page has loaded, at Stop, and after a failed start. When the headset cannot be reached then, the hand-back SHALL be sent at the next connect to the same headset or at the next panel start, never to a different headset and never clearing a hold another live panel owns. The record of the hold SHALL hold no serial or address and SHALL be saved before any put-on is sent.

#### Scenario: Hand-back unreachable

- **WHEN** the headset cannot be reached at Stop and a later Play connects to the same headset
- **THEN** the hand-back is sent then, and a different headset receives none

### Requirement: A remembered Wi-Fi headset that does not answer stays selectable

With the Wi-Fi connection, a remembered headset that does not answer yet, or that adb lists as offline, SHALL keep Run enabled while the status still reads Disconnected and offers no runtime Install. Play SHALL wait for it, cancellable with Stop, then wake it if asleep and start once. Authorization, multiple-device and configuration errors SHALL still end the run.

#### Scenario: Unreachable over Wi-Fi

- **WHEN** a person presses Play over Wi-Fi and the remembered headset does not answer yet
- **THEN** Play retries until it answers or Stop is pressed, then opens the app once

#### Scenario: Status while waiting

- **WHEN** the remembered headset does not answer
- **THEN** the status reads Disconnected, Run stays enabled and no new Run message appears
