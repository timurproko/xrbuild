## RENAMED Requirements

- FROM: `### Requirement: Headset photos show two real eyes`
- TO: `### Requirement: Headset photos show what the wearer sees`

## MODIFIED Requirements

### Requirement: Headset photos show what the wearer sees

While the wearer sees the app alone (VR), a headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, labelled App scene only. While the room shows behind the app (MR), it SHALL be the Quest's own single photo, which holds the room, with no Stereo mark and no fallback wording. When the app cannot give two distinct eye views in VR, the photo SHALL be the single system photo, labelled Mono with the case.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app that shows VR
- **THEN** the Recordings drawer lists a stereo headset photo whose tile hint says App scene only and whose viewer offers Left, Right and Compare

#### Scenario: MR headset photo
- **WHEN** a person takes a photo while the headset app shows MR, with the room behind it
- **THEN** the photo is the Quest's own picture with the room, listed as one MR photo without a Stereo mark, eye switch or Mono case

#### Scenario: VR inside a passthrough session
- **WHEN** the app's output is switched to VR inside a passthrough session, or the app runs on a browser without passthrough
- **THEN** the photo is the stereo still of two app-drawn eyes

#### Scenario: The Quest's own photo fails in MR
- **WHEN** the Quest does not save its picture while the app shows MR
- **THEN** the person reads why in the photo's error notice and no photo is saved

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** the photo is the single system photo, labelled Mono with the same-view case, and carries no Stereo mark

#### Scenario: The app cannot give two eyes
- **WHEN** the app is old, not in a session, paused, on a lost link or too slow, or its two views are less than 20 mm apart
- **THEN** the photo is still taken as the single system photo, and its tile hint says which case it was
