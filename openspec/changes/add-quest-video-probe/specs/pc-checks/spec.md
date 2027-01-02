## ADDED Requirements

### Requirement: The Headset video probe tests log what Meta's capture service does on the Quest

Debug Tests SHALL offer Headset video probe tests that ask Meta's capture service on the Quest, over the run's own adb link, to record video, each into one log. The probe SHALL run only inside its Debug test, SHALL NOT change a device property, pairing or MR/VR behavior, record the generic Android screen, or stop or delete a file it did not make, and Headset Video in the app SHALL stay unavailable until a probe log proves a route.

#### Scenario: Start commands tried in order
- **WHEN** a probe starts a recording
- **THEN** it tries a fixed list of start commands in order and the log gives each tried command's source and the Quest's bounded, sanitized answer, and names the commands not tried

#### Scenario: A clip is removed only when proven
- **WHEN** a recording ends
- **THEN** the clip is copied into a private folder in the test's result and removed from the Quest only after the recording was confirmed finished, the copy has the Quest file's size and its header reads as a video; otherwise it is kept on the Quest and named

#### Scenario: What a clip shows
- **WHEN** a clip was recorded
- **THEN** the log says its size, frame rate, length, tracks and stereo tag, and whether the shipped FFmpeg decoded it or playback is unverified, and it does not decide which eye the clip holds or whether MR shows the room

#### Scenario: Five tests within five minutes
- **WHEN** All steps of a Headset video probe test runs
- **THEN** Cable, Wi-Fi, Recording cap, Stop near the cap and Wi-Fi drop each end within five minutes from Play, shortening a recording to fit and logging it

#### Scenario: A failure of the recording
- **WHEN** the headset keeps recording after Stop or a clip does not play
- **THEN** the run fails, and a refusal, no clip, a kept copy, unverified playback, an unseen link drop or a shortened recording leaves it incomplete
