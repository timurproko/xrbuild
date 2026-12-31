## MODIFIED Requirements

### Requirement: Headset photos show two real eyes

A headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, and SHALL be labelled App scene only. It SHALL leave out the room's passthrough, the system's hands and menus, controller rays and models, and post effects. When the app cannot give two distinct eye views, because it is old, its session is absent or paused, the link was lost, it was too slow, or the two views are less than 20 mm apart, the photo SHALL be the single system photo, labelled Mono with the case, and SHALL NOT be marked Stereo.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app
- **THEN** the Recordings drawer lists a stereo headset photo whose viewer offers Left, Right and Compare and says App scene only

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** the photo is the single system photo, labelled Mono with the same-view case, and carries no Stereo mark

#### Scenario: The app cannot give two eyes
- **WHEN** the app is old, not in a session, paused, on a lost link or too slow
- **THEN** the photo is still taken as the single system photo, and its tile and viewer say which case it was
