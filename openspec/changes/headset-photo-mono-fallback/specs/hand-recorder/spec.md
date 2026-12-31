## MODIFIED Requirements

### Requirement: Headset photos show two real eyes

A headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, labelled App scene only. When the app cannot give two distinct eye views, the photo SHALL be the single system photo, labelled Mono with the case, and SHALL NOT be marked Stereo.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app
- **THEN** the Recordings drawer lists a stereo headset photo whose viewer offers Left, Right and Compare and says App scene only

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** the photo is the single system photo, labelled Mono with the same-view case, and carries no Stereo mark

#### Scenario: The app cannot give two eyes
- **WHEN** the app is old, not in a session, paused, on a lost link or too slow, or its two views are less than 20 mm apart
- **THEN** the photo is still taken as the single system photo, and its tile and viewer say which case it was
