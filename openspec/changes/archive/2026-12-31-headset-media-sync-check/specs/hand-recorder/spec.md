## ADDED Requirements

### Requirement: Recordings tells the person once that the headset keeps a copy in their Meta account

After a headset capture whose reading says media sync is on, Recordings SHALL show once, as the panel's warning with a Got it button, a note that the headset keeps a copy of each photo and video in the person's Meta account. Got it SHALL be saved on this PC. No note SHALL show when the reading says off or unread.


#### Scenario: Sync on
- **WHEN** a headset photo is taken and the headset said media sync is on
- **THEN** Recordings shows the note until the person presses Got it, and not again on this PC

#### Scenario: Sync off or unread
- **WHEN** the headset said media sync is off or said nothing
- **THEN** Recordings shows no note

#### Scenario: The note's words
- **WHEN** the note shows
- **THEN** its title is "Your headset keeps a copy in your Meta account" and its text says Sync photos and videos is on, that deleting in XR Build does not delete the copy, how to turn it off in the headset's Settings > Camera, and that copies can be removed at meta.com/gallery
