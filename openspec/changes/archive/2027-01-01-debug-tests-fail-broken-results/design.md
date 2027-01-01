## Context

Debug Tests ran a check and read its outcome from two things only: a thrown error made it failed, and a missing reading
(`incomplete = true` rules over the readings and phases) made it incomplete. Checks print verdicts such as WRONG or an
answer of no into their logs, which the outcome never read.

## Goals / Non-Goals

Fail a run whose own result is broken, as the test states it, and keep incomplete for a result the run never got. No
change to what a check measures or logs, to the thresholds behind its verdicts, or to stopped and interrupted runs.

## Decisions

- Broken and missing are told apart where the check knows it: a Recorder reading that is stored but not opened, a Hand
  timeline whose export was ready but did not download, a benchmark result file bench:hands listed that does not parse.
  A result never stored, a lane that drew nothing or a part not compared stays missing.
- A check returns `faults` with its measurements: short sentences of what it found broken. Debug Tests collects them
  with the broken readings, removes duplicates and, when any exist, sets the outcome to failed with them as the reason.
  Faults come from the same helpers that print each verdict line, so the log and the outcome cannot disagree.
- Only verdicts a test states as definite count: WRONG lines, an answer of no to the test's own question, a failed
  hand-back the panel logged. A designed fallback with its reason (a mono photo, boxes an app may hide) is not a fault.
- A Live Pointer dot off its ray's tip is read again on every later row, so it is one fault at its farthest distance.

## Risks / Trade-offs

- Runs that read done before can now read failed where their own log already said WRONG or no; that is the intent.
- A fallback such as MR falling back to VR still reads as before in each test; making those consistent is separate.
