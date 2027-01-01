## Why

Small fixes to the control panel's interface, delivered together. In the status bar's More menu, Rebuild showed the
hover text "Rebuild everything from zero" and Restart showed "Restart the panel"; both only repeat the row's label and
are not wanted. Recordings showed a yellow note that the headset keeps a copy in the person's Meta account, with Got it;
that note is not wanted either, and the headset media sync reading behind it served nothing else. A Hands take was
saved as Untitled take, while a photo from the same app is named after it; a take should be named after its app too.
The running Debug test dialog kept Next and Stop test at the header's right, squeezing a step name such as Each
connected monitor in turn onto three lines, with Running before the step count while the step rows keep their pills at
the right; the page header's run control already has Stop. In a test's Tests list a step showed Done only while it was selected, so what was done could not be seen.
In Debug Tests, the test dialog replaced any question longer than 64 characters, or of two sentences, with Choose what
you see, so a person met Yes, No and Did not look, or Reference seen and Reference unavailable, without the question
they answer. Hand appearance spoke of a reference the wearer could not place, and asked about the Quest's own hands even
when the app's preset draws only a skeleton. The current substep dot was a wide pill. A test's empty Results tab had
more space above and below its note than at its sides. A run's report listed its ZIP and each saved file separately,
and copying the ZIP meant opening the report first.

## What Changes

- Rebuild and Restart in More show no hover text while they are available and nothing needs them. A reason still shows:
  why a row is unavailable, or why a restart is needed.
- Recordings no longer shows the media sync note, its Got it button or the saved Got it state. The panel no longer reads
  the Quest's media sync after a headset photo, and Headset stereo photos no longer logs media sync or asks about
  meta.com/gallery. Photos, Copy, Save and Delete are unchanged.
- A Hands take recorded in a running app is saved under the app's name, the one its photos take, so its card and the
  viewer's title show it. A take without an app, and one saved before, keep their names; a rename still replaces it.
- The running Debug test dialog's header holds the title across its full width, with the step count under it at the
  left and Running at the right, on the edge of the step rows' pills. Stop test and Next leave the dialog: the page
  header's run control shows Stop, then a Next step icon button, then the camera and Running while a test runs. The
  dialog keeps the answers, Other and Record.

- Each step in a Debug test's Tests list shows the outcome of the newest result that reached it on the platform and app
  chosen in Run, selected or not, read from the saved results; All steps shows its own runs' outcome.
- The dialog always shows a test's question in its own words, and every Debug test's question is short enough for it;
  a test fails when one is not.
- Hand appearance calls the Quest's own hands Meta hands and answers with Yes, No, Same and Different. With a preset that
  draws only a skeleton it asks whether the bones bend with the fingers and records the Meta hands and wrist edge as not
  applicable; with a hand mesh it asks for the Meta hands first, and a No leaves the comparison missing.
- Each substep dot is round and the same size; the current one is in the interactive colour and done ones in a quieter
  grey.
- The empty Results note keeps the card's side padding on every side, and the shared empty note no longer takes a
  paragraph's margins.
- A run's report offers its ZIP as the only file row, and its closed row has a Copy button left of Delete that copies
  the same ZIP.

## Capabilities

### Modified Capabilities

- `control-panel`: hover text in the status bar's More menu.
- `debug-module`: the running test dialog's header, Stop and Next step in the page header's run control, each
  step's latest result in the Tests list, questions in the test dialog, round substep dots, the empty Results note, and
  the run's ZIP as its only file row with Copy on the closed row.
- `hand-recorder`: no media sync note in Recordings, and Hands takes named after their app.
- `pc-checks`: no media sync reading in Headset stereo photos, and Hand appearance questions by the preset the app
  draws.

## Impact

The status bar's More menu, Recordings, the running Debug test dialog and its Design samples, the panel's screenshot routes and headset link, the Headset stereo photos test,
their tests and `docs/pc-checks.md`; the run's capture target metadata and the Recorder's save. Rebuild and Restart still do the same thing, and headset photos are taken as before.
The Debug Tests questions and Results, the shared empty note and step dots with their Design samples and design-system
notes, and the Hand appearance, voice and other tests' questions change too; a run's ZIP holds the same files as before.
