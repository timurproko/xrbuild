## Context

A test asks with `ask(question, choices, display?)`. The dialog showed `displayInstruction` when the test gave one, and
otherwise passed the question through `testDialogMessage`, which replaced a question longer than 64 characters, or of
two sentences, with Choose what you see. Hand appearance asked whether the Quest's own hands were seen as Reference seen
or Reference unavailable, then compared the wrist edge and fingers with Matches reference, whatever the app's Hands
preset draws. The preset's mesh choice is read from the panel's Hands postprocessing route.

Results showed a run's ZIP first and then each shareable file, each with Copy file and Show in Explorer. Every saved
run has a ZIP, made on demand from the run's shareable files.

## Goals / Non-Goals

Show every question; shorten each one instead of hiding it. Ask only what the preset can show. Keep the answers a
report reads and older runs readable. Keep Show in Explorer inside the report. The ZIP's contents do not change:
pictures a test takes are kept in Recordings, and raw captures stay on the PC.

## Decisions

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

- A run with no ZIP does not occur among saved runs today; its disabled Copy and file list are kept for safety.
