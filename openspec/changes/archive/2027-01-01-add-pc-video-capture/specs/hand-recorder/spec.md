## MODIFIED Requirements

### Requirement: One Recordings drawer

The Recordings drawer SHALL list photos, videos and Hands takes newest first with platform and format filters, show each take's recording platform, and open a take without sending it to a running app. Nothing in the panel SHALL send a take into a running app; replay SHALL start only through the Recorder's own requests.

#### Scenario: Open a take
- **WHEN** a person opens a Hands tile
- **THEN** its skeleton plays locally and no running app receives input

## ADDED Requirements

### Requirement: Video from the capture slot

The capture slot's context menu SHALL offer Video beside Photo and Hands. While a video records, the slot SHALL show the same video-camera glyph pressed red with the elapsed time, and the next press SHALL stop it. Video SHALL be recorded on Desktop and Station from the app's own picture, never the monitor. Browser and Headset SHALL list Video disabled with the reason until a verified route exists.

#### Scenario: Record and stop on Desktop
- **WHEN** a person chooses Video on a running Desktop app, presses the slot, then presses it again
- **THEN** one clip is saved and listed first in the Recordings drawer with its length

#### Scenario: Browser app
- **WHEN** a person opens the capture menu for a running Browser app
- **THEN** Video is disabled and its reason says why

### Requirement: Stereo video records one eye

A video of a Desktop or Station run that shows two eyes SHALL record the left eye alone at capture time, so its file holds one eye's picture. Its tile and viewer SHALL carry no Stereo mark, Left, Right or Compare choice, and the viewer's menu SHALL have one Save… command that saves the clip as it is stored. The viewer SHALL play any clip from its start when it opens and repeat it until Repeat, shared with the other formats, is turned off.

#### Scenario: Record a stereo run
- **WHEN** a person records a video of a 3D Desktop or Station run
- **THEN** the saved MP4 is one eye's width and shows only the left eye, and its viewer offers Save… and Delete only

### Requirement: Recoverable, bounded video files

A clip SHALL be written as fragments and kept with a reason when it ends early. Its file SHALL decide its record (one whole fragment keeps it, none removes it; size and length come from the file), so two panels finishing one clip leave one outcome, even beside a delete. A live writer's clip SHALL not be finished by another, and a taken output name keeps its file and no clip. Recording SHALL not start below 1 GiB free or with free space unreadable and SHALL end saved under 256 MiB.

#### Scenario: Disk nearly full
- **WHEN** free space falls below 256 MiB during a recording
- **THEN** the recording stops, the clip stays playable and says the disk was almost full

### Requirement: Video format setting

The Recorder's settings SHALL offer a Video format choice (MP4 Â· H.264 by default, HEVC and AV1) that lists only the formats this PC's GPU records, applies to the next video, and keeps a saved format that is no longer offered visible as not offered.

#### Scenario: Format the GPU cannot record
- **WHEN** a GPU has no hardware AV1 encoder
- **THEN** AV1 is not listed, and a video started in a format that no longer opens is refused with the reason
