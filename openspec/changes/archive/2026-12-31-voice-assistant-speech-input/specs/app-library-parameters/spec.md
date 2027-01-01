## ADDED Requirements

### Requirement: A library can declare a device list

A library parameter of type `device` with source `audio-input` SHALL be drawn in Settings as a dropdown whose first entry is System default and whose other entries are the microphones of the computer showing Settings, by name. Its saved value SHALL be `default` or `device:<name>`; any other value SHALL be refused. A headset SHALL be offered the system default alone.

#### Scenario: A microphone is chosen
- **WHEN** a microphone is picked from the list
- **THEN** its name is saved for that app as `device:<name>` and the app reads it as a setting

#### Scenario: A chosen microphone is unplugged
- **WHEN** the saved microphone is not in the computer's list
- **THEN** it stays listed as not connected and stays chosen

#### Scenario: The list is loading
- **WHEN** the computer's microphones are being read
- **THEN** the dropdown keeps its last value and is disabled, showing Refreshing, and no other control changes

#### Scenario: Names are hidden until allowed
- **WHEN** the browser hides microphone names
- **THEN** the dropdown offers Show microphone names, which asks the browser for access once and lists the names
