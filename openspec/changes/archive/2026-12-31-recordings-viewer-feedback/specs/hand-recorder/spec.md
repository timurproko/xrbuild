## ADDED Requirements

### Requirement: Native photos keep both eyes when the view is 3D

A Desktop or Station photo SHALL be saved side by side, left eye then right eye, exactly when the display host reports that its view was 3D when the photo was taken, and SHALL then open on one eye with Left, Right and Compare. Photos saved before as a single picture SHALL stay as they are.

#### Scenario: Desktop run in 3D
- **WHEN** a person takes a photo of a Desktop run whose display host reports a 3D view
- **THEN** the photo is saved side by side and its viewer offers Left, Right and Compare

#### Scenario: Desktop run in 2D
- **WHEN** a person takes a photo of a Desktop run whose display host reports a 2D view
- **THEN** the photo is saved as a single picture with no eye switch

### Requirement: The viewer's menu opens above the viewer

The full-screen viewer's More options menu SHALL open above the viewer on the press or key that opens it, and Escape SHALL close the menu first and the viewer only on a second press.

#### Scenario: Open and close the menu
- **WHEN** a person presses More options in the viewer and then presses Escape twice
- **THEN** the menu shows above the viewer, the first Escape closes only the menu and the second closes the viewer

### Requirement: The viewer steps between recordings with arrows

The full-screen viewer SHALL show Previous and Next arrow buttons beside its n of m count in the bar over the recording, never over a stereo photo's compare handle or a take's timeline. They and the Left and Right keys SHALL step through the recordings the drawer shows, photos and Hands takes alike. At the first recording Previous SHALL be off, at the last Next SHALL be off, and the keys SHALL stay where they are.

#### Scenario: Step from a photo to a Hands take
- **WHEN** a person opens the newest photo and presses Next
- **THEN** the viewer shows the next recording, a Hands take, with the count 2 of 3 and focus on the viewer, so Left and Right keep stepping

#### Scenario: Step with the keyboard
- **WHEN** a person presses Enter on a focused Next
- **THEN** the next recording opens with focus on Next, or on Previous where Next is off

#### Scenario: Last recording
- **WHEN** a person reaches the last recording
- **THEN** Next is off and pressing Right keeps the last recording open

### Requirement: Copy image in the viewer

A photo's full-screen viewer SHALL show the panel's copy icon button just before More options. It SHALL copy the eye on screen as a PNG image at full resolution, the left eye in Compare, and SHALL then say Copied, or Copy failed in the error tone when the clipboard refuses, 6 px before the button on the header's row, or under the button only where the row has no room. A Hands take's viewer SHALL show no copy button.

#### Scenario: Copy the right eye
- **WHEN** a person shows a stereo photo's right eye and presses Copy image
- **THEN** the clipboard holds the right eye as a PNG at its full size and Copied shows just before the button on the header's row

#### Scenario: Copy at phone width
- **WHEN** a person copies a stereo photo at phone width, where the eye switch fills the header's row
- **THEN** Copied shows under the button and the header keeps its height

#### Scenario: The clipboard refuses
- **WHEN** the browser refuses clipboard access and a person presses Copy image
- **THEN** Copy failed shows before the button in the error tone

### Requirement: A one-line viewer header

The full-screen viewer's header SHALL be one row 45 px tall on every format at every width: the recording's name and platform, a stereo photo's eye switch and the actions, with no line under them. A photo's one-eye reason or App scene only SHALL stay in its tile's hint in the drawer. The viewer's accessible name SHALL say the recording's name and kind.

#### Scenario: Any recording at any width
- **WHEN** a person opens a Hands take, a stereo photo or a one-eye photo at a wide or a phone window
- **THEN** the header is one 45 px row with the name and platform, and nothing under it

#### Scenario: Headset photo with one eye
- **WHEN** a person points at a one-eye headset photo's tile
- **THEN** its hint says Mono and why

### Requirement: One viewer frame for every format

Every recording SHALL open in one viewer frame: the header, the recording edge to edge under it with no frame of its own, and one bar floating over its lower edge with the arrows and the count, and for a take Play, one timeline and the time. The bar and the pointer SHALL leave after 2.5 seconds without input and return on any input, never while a menu is open, the pointer is on the bar or keyboard focus is in it.

#### Scenario: A photo
- **WHEN** a person opens a photo
- **THEN** it fills the space under the header, and the bar over its lower edge holds only the arrows and the count

#### Scenario: No input
- **WHEN** no pointer move, press, wheel or key comes for 2.5 seconds with the pointer off the bar
- **THEN** the bar fades and the pointer hides over the recording until the next input

### Requirement: A take's timeline with In and Out handles

A Hands take's viewer SHALL show its position, In and Out on one timeline, In and Out as handles on the position's track that a drag or their own keys move in 100 ms steps, at least 100 ms apart. Each move SHALL save through the take's range request with the revision the last save returned. Play SHALL run from In to Out and stop at Out, starting from In when the position is outside them.

#### Scenario: Trim with a drag
- **WHEN** a person drags In along the track
- **THEN** In moves in 100 ms steps and every save is accepted with the take's newest revision

#### Scenario: Play stops at Out
- **WHEN** a person presses Space with the position before In
- **THEN** play starts at In and stops at Out

### Requirement: Viewer keys and focus

The viewer SHALL take focus when it opens, and SHALL take it back after a pointer press on one of its controls, except inside an open menu, and after a menu row runs. Left and Right SHALL step recordings unless a slider or the eye switch has focus, Space SHALL play or pause unless a button or tab has focus, and Escape SHALL close an open menu first, then the viewer. Tab SHALL walk the header, the stage, the timeline, Play and the arrows in that order.

#### Scenario: Keys after a click
- **WHEN** a person presses the eye switch and then Left
- **THEN** the previous recording opens

#### Scenario: Tab order
- **WHEN** a person presses Tab in a Hands take's viewer
- **THEN** focus walks Close, Position, In, Out, Play, Previous and Next

### Requirement: Save opens the system's save dialog

The viewer's menu rows SHALL read Save…, or Save left eye… and Save right eye… for a stereo photo, and SHALL open the system's save dialog offering the name a download used. Where the browser has no save dialog, the row SHALL download the file under that name. Cancelling the dialog SHALL save nothing.

#### Scenario: Save the right eye
- **WHEN** a person chooses Save right eye… and accepts the dialog
- **THEN** the right eye is written as a PNG at full resolution under the offered name

#### Scenario: A browser without a save dialog
- **WHEN** a person chooses Save left eye… in a browser that has no save dialog
- **THEN** the left eye downloads under the same name

### Requirement: The Recordings drawer scrolls like Jobs and Logs

The Recordings drawer's tab panel SHALL be its only scroller, as for Jobs and Logs. Its scrollbar SHALL sit at the window's right edge with the page scrollbar's inset and size, never over a tile. The tiles SHALL start at the drawer title and end at the Hide chevron, and they SHALL scroll up to the toolbar line and down to the status bar, with the panel's padding above the first row and below the last.

#### Scenario: Many recordings
- **WHEN** the drawer holds more recordings than fit and a person scrolls it to the end
- **THEN** the scrollbar sits at the window edge beside the last column, and the last row shows whole with the padding under it

### Requirement: Each recording in the drawer is one card

Each recording in the Recordings drawer SHALL be one card in the app's list card style: its picture edge to edge under the card's border, then one row with its name, cut short with an ellipsis, and its platform in plain words at the row's end. Stereo and the kind icon SHALL share one dark backing in the top right corner, the kind icon in the corner. A photo whose file cannot be read SHALL say Cannot be shown and keep its kind icon.

#### Scenario: Stereo photo
- **WHEN** the drawer lists a Station stereo photo
- **THEN** its card shows the left eye edge to edge, Sample and Station in the row under it, and a top right backing with the Stereo mark and then the camera

#### Scenario: Photo that cannot be read
- **WHEN** a photo's file is damaged
- **THEN** its card says Cannot be shown and keeps its camera mark

### Requirement: The recording opened last stays selected

The recording whose viewer is open, and after the viewer closes the one opened last, SHALL be selected with a 2 px edge in the interactive colour on every side, drawn over the picture and kept under the pointer, until another recording opens. Stepping in the viewer SHALL move it. Keyboard focus SHALL be the app's button ring outside the card.

#### Scenario: Close the viewer
- **WHEN** a person opens a photo, closes its viewer and points at its card
- **THEN** the card keeps a 2 px edge in the interactive colour on every side

#### Scenario: Step to another recording
- **WHEN** a person steps to the previous recording in the viewer and closes it
- **THEN** that recording's card is the one selected

## MODIFIED Requirements

### Requirement: One Recordings drawer

The Recordings drawer SHALL list photos and Hands takes newest first with platform and format filters, show each take's recording platform, and open a take without sending it to a running app. Nothing in the panel SHALL send a take into a running app; replay SHALL start only through the Recorder's own requests.

#### Scenario: Open a take
- **WHEN** a person opens a Hands tile
- **THEN** its skeleton plays locally and no running app receives input

### Requirement: Headset photos show two real eyes

A headset photo SHALL be a side-by-side still, left eye then right eye, drawn from the two views of one XR frame, labelled App scene only. When the app cannot give two distinct eye views, the photo SHALL be the single system photo, labelled Mono with the case, and SHALL NOT be marked Stereo.

#### Scenario: Stereo headset photo
- **WHEN** a person takes a photo of a running headset app
- **THEN** the Recordings drawer lists a stereo headset photo whose tile hint says App scene only and whose viewer offers Left, Right and Compare

#### Scenario: One view for both eyes
- **WHEN** the headset gives the same view for both eyes
- **THEN** the photo is the single system photo, labelled Mono with the same-view case, and carries no Stereo mark

#### Scenario: The app cannot give two eyes
- **WHEN** the app is old, not in a session, paused, on a lost link or too slow, or its two views are less than 20 mm apart
- **THEN** the photo is still taken as the single system photo, and its tile hint says which case it was

### Requirement: WebXR hand takes play in the viewer only

A WebXR hand take SHALL play its skeleton in the Recordings viewer, and the panel SHALL NOT replay it into a running app.

#### Scenario: Open a Headset take
- **WHEN** the person opens a Headset Hands take
- **THEN** the skeleton plays locally and the viewer offers no way to send it to a running app
