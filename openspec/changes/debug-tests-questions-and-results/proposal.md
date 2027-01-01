## Why

Small fixes to Debug Tests, delivered with the earlier interface fixes. The test dialog replaced any question longer
than 64 characters, or of two sentences, with Choose what you see, so a person met Yes, No and Did not look, or
Reference seen and Reference unavailable, without the question they answer. Hand appearance spoke of a reference the
wearer could not place, and asked about the Quest's own hands even when the app's preset draws only a skeleton. The
current substep dot was a wide pill. A test's empty Results tab had more space above and below its note than at its
sides. A run's report listed its ZIP and each saved file separately, each with Copy, and copying the ZIP meant opening
the report first.

## What Changes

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

- `debug-module`: questions in the test dialog, round substep dots, the empty Results note, and the run's ZIP as its
  only file row with Copy on the closed row.
- `pc-checks`: Hand appearance questions by the preset the app draws.

## Impact

The Debug Tests dialog and Results, the shared empty note and step dots with their Design samples and design-system
notes, the Hand appearance, voice and other tests' questions, their tests and `docs/pc-checks.md`. A run's ZIP holds
the same files as before.
