## Decisions

- Repeat and the open-playing start live in the viewer's shared bar: the bar takes a `repeat` state and its toggle, and
  a format with a clock passes them, so a later video format gets the same control. The choice is kept in the page's
  local storage like the eye choice and is read once per viewer.
- Opening a take plays only the skeleton the panel already reads. The panel sends no select or play request to the
  Recorder, so opening never replays into a running app.
- The time adds tenths against a length under 10 seconds. Whole seconds show a 1.5 second take as 0:01 / 0:01 from its
  middle to its end; longer takes keep m:ss.
- The Compare divider is the design system's `ResizeHandle` (a focusable separator with the two-way cursor) widened to
  32 px of grab area and centred on the line. A drag captures the pointer and moves by the distance from where it
  started, so it continues off the line and a press never jumps the line or moves the photo. The release also sets
  the position, because Chrome can deliver a release before the last move of the same frame.
- The divider's frames sit in their own stacking context below the bar. The lower frame is clipped to the left of the
  line, as the upper one is to its right, so a transparent photo never shows the other eye through it.
- The selected recording card uses the same rule as a selected sidebar row instead of its own 2 px edge, so both
  follow the tokens when either changes.
- A tile's tooltip uses the panel's one date and time format, now shared with the agent test time. A photo or take
  saved without its time is dated by its file's modification time, which the screenshot list and the Recorder's take
  list now send; the kind stays in the tile's accessible name.
- The viewer header reads the main header's measured height and inline padding, and its title uses the app name's
  class, so a later change to the main header carries over.
