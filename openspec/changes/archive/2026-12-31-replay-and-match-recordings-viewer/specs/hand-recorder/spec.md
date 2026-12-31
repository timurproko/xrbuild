## ADDED Requirements

### Requirement: Compare's divider drags like a resize handle

A stereo photo's Compare divider SHALL be a focusable separator with the sidebar's two-way resize cursor and its resize
handle's hover and pressed looks. A person SHALL drag it by its line or its handle with the mouse or by touch through a
grab area wider than the line, and the drag SHALL follow the pointer off the line without panning or changing the
photo. With the divider focused, the arrow keys, Home and End SHALL move it.

#### Scenario: Drag the line
- **WHEN** a person presses on the line of a stereo photo in Compare and drags it to the right
- **THEN** the divider follows the pointer, the resize cursor shows throughout, and the photo stays where it was

#### Scenario: Keys
- **WHEN** a person focuses the divider and presses Home, then End
- **THEN** the divider moves to the left edge, then to the right edge

### Requirement: Compare shows each eye on its own side

Each side of the Compare divider SHALL show only its own eye, also on a photo with transparent pixels, and the line
SHALL pass behind the viewer's bar.

#### Scenario: Transparent photo
- **WHEN** a person compares a stereo photo whose pixels are partly transparent
- **THEN** the left of the divider shows only the left eye and the right of it only the right eye

#### Scenario: Line under the bar
- **WHEN** the divider crosses the bar over the photo's lower edge
- **THEN** the bar covers the line

### Requirement: A take opens playing and repeats

A Hands take SHALL open playing from In, also when reached with the viewer's arrows, without a request to the Recorder.
A Repeat toggle beside Play, on until a person turns it off and remembered across recordings and reloads, SHALL go on
from In when play reaches Out.

#### Scenario: Open a take
- **WHEN** a person opens a Hands take, or reaches one with Next
- **THEN** it plays from In with Repeat pressed, and no running app receives anything

#### Scenario: Repeat goes round
- **WHEN** Repeat is on and play reaches Out
- **THEN** play goes on from In

#### Scenario: Choice remembered
- **WHEN** a person turns Repeat off and reloads the panel
- **THEN** the next take opens with Repeat off

### Requirement: A card's tooltip is when its recording was made

Pointing at a recording's card in the Recordings drawer SHALL show the date and time the recording was made, in the
panel's date and time format and local time, followed by a photo's one fact when it has one. A photo or take saved
without that time SHALL be dated by its file's time. The kind SHALL stay in the card's accessible name.

#### Scenario: New take
- **WHEN** a person points at the card of a take made on 31 December 2026 at 17:45 local time in an English (US) panel
- **THEN** its tooltip reads Dec 31, 2026, 5:45 PM

#### Scenario: Older take
- **WHEN** the drawer lists a take saved before takes kept the time they were made
- **THEN** its tooltip gives its file's date and time

### Requirement: The viewer header lines up with the main header

The viewer's name SHALL have the app name's text style and start at its left edge and baseline, a long name SHALL end
in an ellipsis before the eye switch, and the header's actions SHALL end at the main header's right edge.

#### Scenario: Long name
- **WHEN** a person opens a stereo photo with a name longer than the room before the eye switch
- **THEN** the name ends in an ellipsis before Left, Right and Compare, and the photo and the bar still fit

## MODIFIED Requirements

### Requirement: A one-line viewer header

The full-screen viewer's header SHALL be one row with the main header's height on every format at every width: the
recording's name and platform, a stereo photo's eye switch and the actions, with no line under them. A photo's one-eye
reason or App scene only SHALL stay in its card's tooltip in the drawer. The viewer's accessible name SHALL say the
recording's name and kind.

#### Scenario: Any recording at any width
- **WHEN** a person opens a Hands take, a stereo photo or a one-eye photo at a wide or a phone window
- **THEN** the header is one row of the main header's height with the name and platform, and nothing under it

#### Scenario: Headset photo with one eye
- **WHEN** a person points at a one-eye headset photo's card
- **THEN** its tooltip says Mono and why

### Requirement: One viewer frame for every format

Every recording SHALL open in one viewer frame: the header, the recording edge to edge under it with no frame of its
own, and one bar floating over its lower edge with the arrows and the count, and for a take Play, Repeat, one timeline
and the time. The bar and the pointer SHALL leave after 2.5 seconds without input and return on any input, never while
a menu is open, the pointer is on the bar or keyboard focus is in it.

#### Scenario: A photo
- **WHEN** a person opens a photo
- **THEN** it fills the space under the header, and the bar over its lower edge holds only the arrows and the count

#### Scenario: No input
- **WHEN** no pointer move, press, wheel or key comes for 2.5 seconds with the pointer off the bar
- **THEN** the bar fades and the pointer hides over the recording until the next input

### Requirement: A take's timeline with In and Out handles

A Hands take's viewer SHALL show its position, In and Out on one timeline, In and Out as handles on the position's
track that a drag or their own keys move in 100 ms steps, at least 100 ms apart. Each move SHALL save through the take's
range request with the revision the last save returned. Play SHALL run from In to Out and, with Repeat off, stop at Out,
starting from In when the position is outside them. A take shorter than 10 seconds SHALL show its time in tenths.

#### Scenario: Trim with a drag
- **WHEN** a person drags In along the track
- **THEN** In moves in 100 ms steps and every save is accepted with the take's newest revision

#### Scenario: Play stops at Out
- **WHEN** Repeat is off and a person presses Space with the position before In
- **THEN** play starts at In and stops at Out, where the time reads Out

#### Scenario: Short take
- **WHEN** a 1 second take is halfway through
- **THEN** the time reads 0:00.5 / 0:01.0

### Requirement: Viewer keys and focus

The viewer SHALL take focus when it opens, and SHALL take it back after a pointer press on one of its controls, except
inside an open menu, and after a menu row runs. Left and Right SHALL step recordings unless a slider, the eye switch or
the Compare divider has focus, Space SHALL play or pause unless a button or tab has focus, and Escape SHALL close an
open menu first, then the viewer. Tab SHALL walk the header, the stage, the timeline, Play, Repeat and the arrows.

#### Scenario: Keys after a click
- **WHEN** a person presses the eye switch and then Left
- **THEN** the previous recording opens

#### Scenario: Tab order
- **WHEN** a person presses Tab in a playing Hands take's viewer
- **THEN** focus walks More actions, Close, Position, In, Out, Pause, Repeat, Previous and Next

### Requirement: The recording opened last stays selected

The recording whose viewer is open, and after the viewer closes the one opened last, SHALL have a selected sidebar app
row's edge colour, width, fill and corner radius until another recording opens, and a pointed card a sidebar row's
hover look, neither moving its picture in either theme. Stepping in the viewer SHALL move the selection. Keyboard focus
SHALL be the app's button ring outside the card.

#### Scenario: Close the viewer
- **WHEN** a person opens a photo, closes its viewer and points at its card
- **THEN** the card keeps the selected app row's look

#### Scenario: Step to another recording
- **WHEN** a person steps to the previous recording in the viewer and closes it
- **THEN** that recording's card is the one selected
