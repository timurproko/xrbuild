## ADDED Requirements

### Requirement: Recordings tells the person once that the headset keeps a copy in their Meta account

After a headset capture whose reading says media sync is on, Recordings SHALL show once, as the panel's warning with a Got it button, the title "Your headset keeps a copy in your Meta account" and the text "Sync photos and videos is on, so your headset also keeps a copy of each photo and video in your Meta account. Deleting it in XR Build does not delete that copy. To stop it, turn off Sync photos and videos in the headset's Settings > Camera. You can remove copies at meta.com/gallery." Got it SHALL be saved on this PC. No note SHALL show when the reading says off or unread.

#### Scenario: Sync on
- **WHEN** a headset photo is taken and the headset said media sync is on
- **THEN** Recordings shows the note until the person presses Got it, and not again on this PC

#### Scenario: Sync off or unread
- **WHEN** the headset said media sync is off or said nothing
- **THEN** Recordings shows no note
