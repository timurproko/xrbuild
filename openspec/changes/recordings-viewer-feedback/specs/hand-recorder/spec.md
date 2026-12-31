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

The full-screen viewer SHALL show Previous and Next arrow buttons beside its n of m count, in a row under the picture or the Hands controls, so they never cover a stereo photo's compare line or the Hands transport. They and the Left and Right keys SHALL step through the recordings the drawer shows, photos and Hands takes alike. At the first recording Previous SHALL be off, at the last Next SHALL be off, and the keys SHALL stay where they are.

#### Scenario: Step from a photo to a Hands take
- **WHEN** a person opens the newest photo and presses Next
- **THEN** the viewer shows the next recording, a Hands take, with the count 2 of 3 and focus kept on Next

#### Scenario: Last recording
- **WHEN** a person reaches the last recording
- **THEN** Next is off and pressing Right keeps the last recording open

### Requirement: Copy image in the viewer

A photo's full-screen viewer SHALL show the panel's copy icon button just before More options. It SHALL copy the eye on screen as a PNG image at full resolution, the left eye in Compare, and SHALL then say Copied beside the button, or Copy failed in the error tone when the clipboard refuses. A Hands take's viewer SHALL show no copy button, and More options SHALL NOT offer Copy again.

#### Scenario: Copy the right eye
- **WHEN** a person shows a stereo photo's right eye and presses Copy image
- **THEN** the clipboard holds the right eye as a PNG at its full size and Copied shows beside the button

#### Scenario: The clipboard refuses
- **WHEN** the browser refuses clipboard access and a person presses Copy image
- **THEN** Copy failed shows beside the button


### Requirement: A one-line viewer header

The full-screen viewer's header SHALL show the recording's name and its platform on one line, with no Photo, Video or Hands word under them. A second line SHALL appear only for a fact the name and platform do not give: Mono with its reason for a one-eye photo, or App scene only for a headset photo of the app's scene alone. The viewer's accessible name and the tile's tooltip SHALL keep saying what the recording is.

#### Scenario: Photo with nothing more to say
- **WHEN** a person opens a Browser photo or a Hands take
- **THEN** the header is the name and platform on one line, with no line under it

#### Scenario: Headset photo with one eye
- **WHEN** a person opens a headset photo taken as the single system photo
- **THEN** the line under the name says Mono and why, and nothing else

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
