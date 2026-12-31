## ADDED Requirements

### Requirement: The headset stereo photos test compares eyes, markers and layers in one log

Debug Tests SHALL offer Headset stereo photos, one step per Cable and Wi-Fi, that takes a photo in VR, MR and VR again, and logs for each whether the eyes differ, whether the left-only and right-only markers landed in their own halves, how much of each eye is transparent and which layers are absent by design.

#### Scenario: Two distinct eyes
- **WHEN** a photo holds two real views
- **THEN** the log says each marker was in its own eye and the eyes differ

#### Scenario: A lane cannot run
- **WHEN** the Quest is not reachable over a link
- **THEN** the log names the lane and why it was skipped, and the test is not recorded as complete
