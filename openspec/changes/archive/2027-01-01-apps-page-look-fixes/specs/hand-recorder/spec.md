## MODIFIED Requirements

### Requirement: The viewer header lines up with the main header

The viewer's header SHALL have the main header's look on every format: its background, and no line of its own. The viewer's name SHALL have the app name's text style and start at its left edge and baseline, and the platform SHALL follow it as the plain grey second word, as the page name follows XR Build, with no badge. A long name SHALL end in an ellipsis before the eye switch. The header's actions SHALL end at the main header's right edge and draw their icons at the main header's icon size, in its grey.

#### Scenario: Long name
- **WHEN** a person opens a stereo photo with a name longer than the room before the eye switch
- **THEN** the name ends in an ellipsis before Left, Right and Compare, and the photo and the bar still fit

#### Scenario: Any recording
- **WHEN** a person opens a photo, a stereo photo or a Hands take
- **THEN** its header has the Apps header's background and no line under it, the name then the platform in grey as XR Build then Apps, and Copy, More actions and Close at the Apps header's icon size and grey
