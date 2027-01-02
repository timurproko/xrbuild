## ADDED Requirements

### Requirement: The Headset video probe tests log what Meta's capture service does on the Quest

Debug Tests SHALL offer Headset video probe tests for Cable and Wi-Fi that ask Meta's capture service on the Quest, over the run's own adb link, to record video into one log, and Headset Video in the app SHALL stay unavailable until a probe log proves a route.

#### Scenario: The probe touches only its own recording
- **WHEN** a probe runs
- **THEN** it runs only inside its Debug test, changes no device property, pairing or MR/VR behavior, does not record the generic Android screen, deletes no file on the Quest and sends Stop only for a recording it started and saw recording

#### Scenario: Start commands tried in order
- **WHEN** a probe starts a recording
- **THEN** it tries a fixed list of start commands in order and the log gives each tried command's source and the Quest's bounded, sanitized answer, and names the commands not tried

#### Scenario: A busy or unreadable recorder is refused
- **WHEN** the recorder property does not read 0, cannot be read, or a video file appeared on its own
- **THEN** nothing is started or stopped and the log says why

#### Scenario: The clip is copied and the original stays
- **WHEN** a recording ends
- **THEN** the clip it made is copied into a private folder in the test's result after the recording was confirmed finished, and the Quest's original is left in place and named

#### Scenario: What a clip shows
- **WHEN** a clip was recorded
- **THEN** the log says its size, frame rate, length, tracks and stereo tag from the shipped FFprobe, whether the shipped FFmpeg decoded it and saved a frame or playback is unverified, and it does not decide which eye the clip holds or whether MR shows the room

#### Scenario: Each clip is logged as it ends
- **WHEN** a later phase fails
- **THEN** the log still holds every clip that had already ended, and a prompt answer names only the clips recorded and decoded

#### Scenario: The test's end ends the probe
- **WHEN** the test is stopped, its Play deadline passes or its run is replaced during a recording
- **THEN** the probe stops its own recording, leaves the clip on the Quest, and the test's hold is released only afterwards

#### Scenario: A failure of the recording
- **WHEN** the headset keeps recording after Stop or a clip does not play
- **THEN** the run fails, and a refusal, no clip, a failed copy, unverified playback or a clip without a saved frame leaves it incomplete
