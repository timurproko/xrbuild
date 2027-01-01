## ADDED Requirements

### Requirement: Headset photos are sharp by default

A headset photo SHALL be taken at a fixed sharper size with no setting. In MR the Quest's own photo SHALL be asked for at 2160x2160 on the capture request alone, changing no headset setting, and SHALL be kept at the size the headset returns. In VR each eye SHALL be drawn at 2x the recommended eye size with 4x anti-aliasing and never smaller than the run's own Render scale gives; when that frame cannot be drawn, the next size down SHALL be drawn.

#### Scenario: MR photo
- **WHEN** a person takes a photo while the headset app shows MR
- **THEN** the Quest is asked for 2160x2160 and the photo is listed at the size it returned

#### Scenario: The large VR frame cannot be drawn
- **WHEN** the app cannot draw each eye at 2x the recommended size
- **THEN** the photo is drawn at the next size down and still listed
