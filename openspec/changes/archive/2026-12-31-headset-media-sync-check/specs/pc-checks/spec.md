## ADDED Requirements

### Requirement: The headset stereo photos test logs whether the Quest syncs each photo to the Meta account

Headset stereo photos SHALL log one `Media sync:` line under each photo the Quest's capture service took, saying what the headset said about media sync and whether an upload followed, with its seconds after the photo and whether it came before or after XR Build removed the headset's file. It SHALL read the window again at the end for late uploads and add a summary. It SHALL log only fixed words and change no headset setting.


#### Scenario: Sync on with an upload
- **WHEN** the headset says media sync is on and logs an upload after an MR photo
- **THEN** the log says the photo uploaded to the headset's Meta account, how many seconds after the photo, and before or after the headset file was removed, and the gallery question is asked once

#### Scenario: Sync off
- **WHEN** the headset says media sync is off
- **THEN** the log says it is off and not uploaded, and the gallery question is not asked

#### Scenario: The headset says nothing
- **WHEN** no media sync line is logged
- **THEN** the log says the headset said nothing about media sync

#### Scenario: The gallery question
- **WHEN** an upload was logged
- **THEN** the test asks once whether the MR photo is still at meta.com/gallery, with Yes, No and Did not look, and asks nothing when no upload was logged
