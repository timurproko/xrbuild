## MODIFIED Requirements

### Requirement: The viewer header lines up with the main header

The viewer's header SHALL have the main header's background and no line of its own. Its name SHALL have the app name's text style and start at its left edge and baseline, followed by the platform as a standard neutral label; a long name SHALL end in an ellipsis before the eye switch. Its actions SHALL end at the main header's right edge, with the shared modal More actions and Close controls and their spacing.

#### Scenario: Long name
- **WHEN** a person opens a stereo photo with a name longer than the room before the eye switch
- **THEN** the name ends in an ellipsis before Left, Right and Compare, and the photo and the bar still fit

#### Scenario: Any recording
- **WHEN** a person opens a photo, a video or a Hands take
- **THEN** its header has the Apps header's background and no line under it, the name then a neutral platform label, and the same More actions and Close size and spacing as other modals

### Requirement: Video from the capture slot

The capture slot's context menu SHALL offer Video beside Photo and Hands. While a video records, the slot SHALL show the same video-camera glyph pressed red with the elapsed time, and the next press SHALL stop it. Desktop and Station SHALL record the app's own picture, and supported Chromium Browser runs SHALL record only the verified launch-owned preview viewport. Unverified Browser runs and Headset SHALL list Video disabled without reason text or tooltips.

#### Scenario: Record and stop on Desktop
- **WHEN** a person chooses Video on a running Desktop app, presses the slot, then presses it again
- **THEN** one clip is saved and listed first in the Recordings drawer with its length

#### Scenario: Browser app
- **WHEN** a person records an owned Chromium preview and presses Stop
- **THEN** the existing Recorder lists a playable video of that preview

#### Scenario: Ownership changes
- **WHEN** the bound preview navigates, closes or can no longer be verified
- **THEN** recording ends without capturing another page and the existing store keeps any playable whole fragments

#### Scenario: Unsupported browser or unreported layout
- **WHEN** the running Browser preview does not have a verified capture route or cannot report a safe current video layout
- **THEN** Video is disabled without showing a reason in the menu

#### Scenario: The Browser layout changes
- **WHEN** the app's reported layout changes or its canvas is replaced during a Browser recording
- **THEN** recording ends and the existing store keeps any playable whole fragments

## ADDED Requirements

### Requirement: The capture divider stays neutral

The capture button’s divider SHALL match the other transport buttons in Ready, Recording and Stopping.

#### Scenario: An active video capture

- **WHEN** a video is recording or stopping, including while the pointer is over the camera button
- **THEN** the recording treatment stays red while the divider between the camera and status cell stays neutral
