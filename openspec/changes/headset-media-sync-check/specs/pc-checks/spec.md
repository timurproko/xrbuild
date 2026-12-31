## ADDED Requirements

### Requirement: The headset stereo photos test logs whether the Quest syncs each photo to the Meta account

Headset stereo photos SHALL log one `Media sync:` line under each photo the Quest's capture service took (an MR photo, or a VR photo that fell back to the single system view) saying whether the headset said media sync is on or off, whether an upload was logged and, for an upload, how many seconds after the photo and before or after XR Build removed the headset's file. After the last photo it SHALL read the whole window again for late uploads and add a summary of the preference, how many photos uploaded and their timing against the removal. Only when an upload was logged SHALL it ask once whether the MR photo is still at meta.com/gallery, with Yes, No and Did not look. It SHALL change no headset setting and log only fixed words, never a log line, account name, file name or address.

#### Scenario: Sync on with an upload
- **WHEN** the headset says media sync is on and logs an upload after an MR photo
- **THEN** the log says the photo uploaded to the headset's Meta account, how many seconds after the photo, and before or after the headset file was removed, and the gallery question is asked once

#### Scenario: Sync off
- **WHEN** the headset says media sync is off
- **THEN** the log says it is off and not uploaded, and the gallery question is not asked

#### Scenario: The headset says nothing
- **WHEN** no media sync line is logged
- **THEN** the log says the headset said nothing about media sync
