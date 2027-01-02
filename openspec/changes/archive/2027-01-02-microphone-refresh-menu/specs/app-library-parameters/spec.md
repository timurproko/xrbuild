## MODIFIED Requirements

### Requirement: A library can declare a device list

A library parameter of type `device` with source `audio-input` SHALL be drawn in Settings as a dropdown whose first entry is System default and whose other entries are the microphones of the computer showing Settings, each by its short name. It SHALL save `default` or `device:<name>` with the full name and refuse any other value. On Headset it SHALL show the headset's own microphone, disabled. Only the person's opening of the dropdown or its Refresh SHALL ask the browser for the microphone.

#### Scenario: A microphone is chosen
- **WHEN** a microphone is picked from the list
- **THEN** its full name is saved for that app as `device:<name>`, the app reads it as a setting, and the closed dropdown shows its short name

#### Scenario: Names are shown short
- **WHEN** the computer has a microphone named `Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)`
- **THEN** the list and the closed dropdown show it as Elgato Wave:3 MK.2, the name in its first brackets, and a name without brackets shows whole

#### Scenario: Two names would read the same
- **WHEN** two microphones have the same name in their first brackets
- **THEN** both are shown by their whole names

#### Scenario: A chosen microphone is unplugged
- **WHEN** the browser shows the names and the saved microphone is not in the computer's list
- **THEN** it stays listed as not connected and stays chosen

#### Scenario: A microphone chosen on this computer while the app runs on a headset
- **WHEN** the app's platform is a headset and its saved microphone is one of this computer's
- **THEN** the dropdown shows Headset microphone, the choice stays saved without reading not connected, and no small tab or library tab shows a warning dot for it

#### Scenario: The microphones change
- **WHEN** a microphone is plugged in or out
- **THEN** the list reads the microphones again and keeps its value, and an open list stays open

#### Scenario: The list is loading
- **WHEN** the computer's microphones are first being read
- **THEN** the dropdown keeps its last value and is disabled, showing Refreshing, and no other control changes

#### Scenario: Names are hidden until allowed
- **GIVEN** the browser hides microphone names and loading the page asked nothing
- **WHEN** the person opens the dropdown
- **THEN** it opens showing System default and the browser asks for the microphone at the same moment
- **AND** once the person allows it, the open list fills with the names without closing, the microphone is closed once they are read, and later openings show them without asking

#### Scenario: The question is closed
- **GIVEN** the browser asked for the microphone
- **WHEN** the person closes the question without answering
- **THEN** System default stays usable, a line under the dropdown says why no names are listed and how to allow it, and the next opening asks again

#### Scenario: The question is refused
- **GIVEN** the browser asked for the microphone
- **WHEN** the person refuses
- **THEN** System default stays usable, a line under the dropdown says to allow the microphone from the address bar, and later openings do not ask

#### Scenario: Refresh asks while names are hidden
- **GIVEN** the browser hides microphone names and the person has not refused its question, or closed it
- **WHEN** the person right-clicks the dropdown, or presses its context-menu key or Shift+F10, and chooses Refresh
- **THEN** the browser asks for the microphone while the dropdown shows Refreshing, disabled
- **AND** once the person allows it, the list holds the names and the microphone is closed once they are read

#### Scenario: Refresh once names are shown
- **GIVEN** the browser shows the microphone names
- **WHEN** the person chooses Refresh
- **THEN** the list reads the microphones again without asking, and lists one plugged in since

#### Scenario: Refresh after a refusal
- **GIVEN** the person refused the browser's question
- **WHEN** the person chooses Refresh
- **THEN** the browser is not asked, the list reads the microphones again, and the line about the address bar stays

#### Scenario: Headset uses its own microphone
- **WHEN** Headset is the chosen platform
- **THEN** the dropdown shows Headset microphone, disabled, with no line, warning or Refresh, and the browser is not asked
- **AND** the saved microphone stays, and Desktop and Browser show it again
