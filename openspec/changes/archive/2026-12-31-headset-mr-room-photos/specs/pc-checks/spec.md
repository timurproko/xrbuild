## MODIFIED Requirements

### Requirement: The headset stereo photos test compares eyes, markers and layers in one log

Debug Tests SHALL offer Headset stereo photos, one step per Cable and Wi-Fi, that takes a photo in VR, MR and VR again in one log. For a VR photo it SHALL log whether the eyes differ, whether the left-only and right-only markers landed in their own halves, how much of each eye is transparent and which layers are absent by design. An MR photo SHALL pass only as one picture from the Quest's own capture, stored as MR without a fallback case.

#### Scenario: Two distinct eyes
- **WHEN** a VR photo holds two real views
- **THEN** the log says each marker was in its own eye and the eyes differ

#### Scenario: MR photo with the room
- **WHEN** the MR photo is one picture from the Quest's own capture
- **THEN** the log names its size and passes it as one picture with the room, and two app-drawn eyes in MR are logged as wrong

#### Scenario: A lane cannot run
- **WHEN** the Quest is not reachable over a link
- **THEN** the log names the lane and why it was skipped, and the test is not recorded as complete
