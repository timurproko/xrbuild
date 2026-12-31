## ADDED Requirements

### Requirement: Headset photos show two real eyes

A headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, and SHALL be labelled App scene only. It SHALL leave out the room's passthrough, the system's hands and menus, controller rays and models, and post effects. A frame without a named left and right view, or whose views are less than 20 mm apart, SHALL save nothing and say why.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app
- **THEN** the Recordings drawer lists a stereo headset photo whose viewer offers Left, Right and Compare and says App scene only

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** no photo is saved and the person is told the eyes were the same view
