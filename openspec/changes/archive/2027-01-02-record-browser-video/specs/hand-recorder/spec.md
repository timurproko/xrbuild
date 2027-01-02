## MODIFIED Requirements

### Requirement: Video from the capture slot

The capture slot's context menu SHALL offer Video beside Photo and Hands. While a video records, the slot SHALL show the same video-camera glyph pressed red with the elapsed time, and the next press SHALL stop it. Desktop and Station SHALL record the app's own picture, and supported Chromium Browser runs SHALL record only the verified launch-owned preview viewport. Unverified Browser runs and Headset SHALL list Video disabled with the reason.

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
- **THEN** Video is disabled and its reason says why

#### Scenario: The Browser layout changes
- **WHEN** the app's reported layout changes or its canvas is replaced during a Browser recording
- **THEN** recording ends and the existing store keeps any playable whole fragments

### Requirement: Stereo video records one eye

A video of a Desktop, Station or Browser run that shows two side-by-side eyes SHALL record the left eye alone at capture time, so its file holds one eye's picture. Its tile and viewer SHALL carry no Stereo mark, Left, Right or Compare choice, and the viewer's menu SHALL have one Save… command that saves the clip as it is stored. The viewer SHALL play any clip from its start when it opens and repeat it until Repeat, shared with the other formats, is turned off.

#### Scenario: Record a stereo run
- **WHEN** a person records a video of a 3D Desktop or Station run
- **THEN** the saved MP4 is one eye's width and shows only the left eye, and its viewer offers Save… and Delete only

#### Scenario: Record side-by-side Browser video
- **WHEN** a person records a side-by-side Browser preview
- **THEN** the saved MP4 contains only the left eye and has one Save… command

## ADDED Requirements

### Requirement: Live, bounded Browser encoding

A supported Browser preview SHALL be encoded live with the selected available hardware format into the existing fragmented video store, with the preview's shape kept inside a 1920×1080 bound. The writer SHALL bound its queue, count dropped frames, retain a still picture for the elapsed time and stop with the run or panel.

#### Scenario: A still preview
- **WHEN** a Browser preview remains still while video records
- **THEN** the saved clip holds that picture for the elapsed recording time

#### Scenario: Hardware encoding unavailable
- **WHEN** the selected format's hardware encoder does not open
- **THEN** recording is refused with its reason and software encoding is not substituted
