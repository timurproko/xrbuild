## Context

The status bar publishes each More row's hover text from `status-bar.js`. Rebuild's text was a fixed hint, and Restart
fell back to a fixed idle text when no reason applied. The shared tooltip enhancer shows an element's `data-tooltip`, or
its `aria-label` when that attribute is missing.

After each headset photo the panel read the Quest's log for its media sync setting. The reading turned on a Recordings
note, saved per PC with Got it, and Headset stereo photos logged it with a late re-read and a meta.com/gallery question.

The Recorder saves a take's name when it finishes, as Untitled take unless told otherwise. A take's card and the
viewer's title show that name. A photo is named from the run's app name when it is taken. A saved take holds its
platform and input sources, but not the app it was recorded in.

The running test dialog (`RunModal`, one component for every test) floats beside the page with a sticky header band it
moves by. Next and Stop test sat in the band's corner actions, beside the title and the Running and step count line.

A test asks with `ask(question, choices, display?)`. The dialog showed `displayInstruction` when the test gave one, and
otherwise passed the question through `testDialogMessage`, which replaced a question longer than 64 characters, or of
two sentences, with Choose what you see. Hand appearance asked whether the Quest's own hands were seen as Reference seen
or Reference unavailable, then compared the wrist edge and fingers with Matches reference, whatever the app's Hands
preset draws. The preset's mesh choice is read from the panel's Hands postprocessing route.

Results showed a run's ZIP first and then each shareable file, each with Copy file and Show in Explorer. Every saved
run has a ZIP, made on demand from the run's shareable files.

## Goals / Non-Goals

Remove hover text that repeats a row's label. Keep every reason: why a row is unavailable (Update in progress, Stop the
running app first), and why a restart is needed (Panel code changed, Panel files changed, plugin services). No change to
what Rebuild or Restart do, to the Panels checkboxes, to Update at the bar's right end, or to More's own tooltip.

Remove the Recordings note and everything that served only it. No change to how a headset photo is taken, saved, pulled
or removed from the headset, or to Photos, Copy, Save and Delete.

Name a new Hands take after its app, with no change to the drawer, the viewer or rename, and no rewrite of saved takes.

Give the running test dialog's title the header's full width and put every control in one place, for every test and
state, from the shared component. No change to what the controls do, the instruction or preparation's list.

Show every question; shorten each one instead of hiding it. Ask only what the preset can show. Keep the answers a
report reads and older runs readable. Keep Show in Explorer inside the report. The ZIP's contents do not change:
pictures a test takes are kept in Recordings, and raw captures stay on the PC.

## Decisions

- Rebuild drops its hint, and Restart's idle text is empty. The rows keep an empty `data-tooltip`, so the enhancer shows
  nothing rather than falling back to the row's `aria-label`, which would repeat the label again.
- Update keeps its idle text: it shows only at the bar's right end, not in More.
- The media sync reading goes with the note: the log parser, the headset clock read before each capture, the
  `screenshots/media-sync` and `screenshots/media-sync-note-ack` routes, the capture's `waitForMediaSync` option and the
  test's Media sync lines, summary and gallery question. Nothing else read it.
- A `media-sync-note.json` already saved beside the recordings folder is left in place and no longer read.
- The run's capture target gains an optional `appName`, the run's app name that photos use. The Recorder passes it as
  the take's name when it saves, with control characters made spaces and cut to the 100-character name limit, since the
  writer refuses such a name and the take would be lost. A standalone Hands session has no app, so its take keeps
  Untitled take. The name is saved in the take itself, so the drawer and viewer need no change and a rename replaces it.
- A take saved earlier does not record its app, so it keeps its saved name; guessing from its time would be wrong for
  a take made while a different app ran.

- Stop test and Next leave the dialog. The page header's run control already held Stop, which ended the test the same
  way, so Next joins it as a `skip-forward` icon button right after Stop, named and tooltipped Next step. Capture
  contributions follow a run control's last run button, so Next is always rendered, hidden between tests and disabled
  in place while the step cannot move on (no `canAdvance`, or a question open), and the camera never lands between Stop
  and Next. The run control is a small component, `TestRunControl`, so the Design gallery draws the same markup. The
  header stays live while a test runs (the floating dialog makes only the page inert), so both are pressed by pointer
  or keyboard in every state. The answers, Other and Record stay in the dialog's body under the instruction.
- The status line is spread across the header: the step count (All steps, the chosen step or Step N of M) under the
  title's text and the Running pill at the right. The header's padding equals the body's, so the pill ends on the edge
  of the step rows' pills.

- A step's label is the outcome of the newest result that reached it, the running one first, then the saved results
  newest first. An All steps run labels All steps with its outcome, each step it finished Done and the step it ended on
  with its outcome; a step run alone labels that step. A test of one step lists no All steps, so its All steps runs
  label that step. Results are filtered by the platform and app chosen in Run, since a result on another headset path
  or app says nothing about this one; the XR Build version is not compared, so an older build's result keeps its label
  until a newer run replaces it. The labels are read from the same saved history Results lists, so a reload, another
  test or a deletion shows them as saved.

- `testDialogMessage` returns the question itself, trimmed and capitalised. A test scans every test's questions,
  including those built from tables, and fails when one would be longer than 64 characters or reach a generic line.
- Hand appearance reads the preset's mesh choice. No mesh means a skeleton preset: one question about the bones, then
  the touches, and the Meta hands and wrist edge are recorded as not applicable. An unreadable choice asks as a mesh.
- The current dot keeps the dots' size and takes the interactive colour; done dots take the hover line colour.
- The shared empty note has no margin. In a card's tab panel where it is alone, it sits the card's inline padding from
  the tabs and from the card's edge.
- The report lists only the ZIP when the run has one, else its files. The closed row's Copy uses the same copy, the same
  Copied pill and the same fallback notice with Download.

## Risks / Trade-offs

- A person who relied on the hover text to learn that Rebuild rebuilds everything no longer sees it; the label and the
  rebuild dialog still say what runs.
- Nothing in the panel says any more that a Quest with Sync photos and videos on keeps its own copy of a capture.
- Next step is an icon without a word, as Stop is; its tooltip and accessible name say Next step.
- A run with no ZIP does not occur among saved runs today; its disabled Copy and file list are kept for safety.
