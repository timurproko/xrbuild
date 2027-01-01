## MODIFIED Requirements

### Requirement: One Recordings drawer

The Recordings drawer SHALL list photos, videos and Hands takes newest first with platform and format filters, show each take's recording platform, and open a take without sending it to a running app. Replay SHALL happen only through "Replay in running app".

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

### Requirement: Stereo video shows one eye

A side-by-side stereo clip SHALL keep both eyes in one timeline. Its tile and viewer SHALL show the left eye by default, the viewer SHALL switch between Left, Right and Compare, and the Save menu SHALL save the original file or either eye as an MP4, in the clip's own format, whose picture is that eye alone. The viewer SHALL play any clip from its start when it opens and repeat it until Repeat, shared with the other formats, is turned off.

#### Scenario: Save one eye
- **WHEN** a person chooses Save right eye on a stereo clip
- **THEN** the saved MP4 is half the clip's width and shows only the right eye

### Requirement: Recoverable, bounded video files

A clip SHALL be written as fragments while it records and kept with a reason when it ends early. The clip's file SHALL decide its record: one whole fragment or more keeps it and none removes it, its width, length and eye layout are read from the file, and two panels finishing one clip SHALL leave one outcome whichever finishes first, even when a delete runs meanwhile. A clip whose writer process still runs SHALL not be finished by another. A start whose output name is already taken SHALL leave that file as it was and keep no clip. Recording SHALL not start below 1 GiB free or when the free space cannot be read and SHALL end saved when under 256 MiB remains.

#### Scenario: Disk nearly full
- **WHEN** free space falls below 256 MiB during a recording
- **THEN** the recording stops, the clip stays playable and says the disk was almost full

### Requirement: Video format setting

The Recorder's settings SHALL offer a Video format choice (MP4 · H.264 by default, HEVC and AV1) that lists only the formats this PC's GPU records, applies to the next video, and keeps a saved format that is no longer offered visible as not offered.

#### Scenario: Format the GPU cannot record
- **WHEN** a GPU has no hardware AV1 encoder
- **THEN** AV1 is not listed, and a video started in a format that no longer opens is refused with the reason
