## ADDED Requirements

### Requirement: A library can declare items required before a run

A library MAY list at most 8 `required` items, each with a unique kebab-case `id`, a `label` and the `subtab` heading that draws it. XR Build SHALL read each as needed, in progress, ready or failed, and an id it does not check as failed. While one is not ready, Play SHALL be disabled with a tooltip naming it and its tab, that small tab and the library's tab SHALL show a warning dot, and a run or preview SHALL be refused.

#### Scenario: An item is not ready
- **WHEN** an app uses a library whose Calibration item, drawn in its Setup small tab, is not ready
- **THEN** Play is disabled with the tooltip Calibration not ready: see Scanner > Setup
- **AND** only Setup and the library's tab show a warning dot, with no Prerequisites block and no Prerequisite label

#### Scenario: The item becomes ready
- **WHEN** the item reads ready
- **THEN** the dots go and Play starts the app

#### Scenario: A run starts before the page knows
- **WHEN** a run or preview starts while an item is not ready
- **THEN** the server refuses it with 409 and the waiting items, and the page opens the item's small tab without an error window
- **AND** a real failure of the run still opens the error window

#### Scenario: An id XR Build does not check
- **WHEN** a library declares an item whose id this version of XR Build does not check
- **THEN** the item reads failed and Play stays disabled

#### Scenario: Invalid required declaration
- **WHEN** `required` is not a list, has more than 8 items, a malformed or repeated id, a blank label, or a `subtab` that names no small-tab heading
- **THEN** the declaration is invalid in both the runtime's check and the panel's manifest validation

## MODIFIED Requirements

### Requirement: A library can declare a device list

A library parameter of type `device` with source `audio-input` SHALL be drawn in Settings as a dropdown whose first entry is System default and whose other entries are the microphones of the computer showing Settings, each by its short name. Its saved value SHALL be `default` or `device:<name>` with the full name; any other value SHALL be refused. A headset SHALL be offered the system default alone. Only the person's opening of the dropdown SHALL ask the browser for the microphone.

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
- **THEN** it stays chosen without reading not connected, and no small tab or library tab shows a warning dot for it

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
