## Context

A check ends with its measurements: phases, result lines and `faults`, what it found broken. Debug Tests reads a run
failed on any fault, incomplete on a missing reading (rules over readings and phases, parts not completed), and done
otherwise. A reading the check took but knows is not a valid reading of what it tests had no channel, so it read done.

## Goals / Non-Goals

Read done only for a valid reading, incomplete for a run without one, and failed for a broken result, the same way in
every test. No change to what a check measures, to its log lines, or to the thresholds behind its verdicts.

## Decisions

- A check returns `missing` beside `faults`: short sentences of the readings it took that are not valid. Debug Tests
  reads the run incomplete when any exists and gives them, without duplicates, as the reason; faults still win. Both
  come from the helpers beside the ones that print each verdict, so the log and the outcome cannot disagree.
- Invalid, not broken: a run the host did not set up as the variant names (Sync render state, a camera view the
  host.log does not show), a Not tested verdict, a page that did not report what the verdict needs, a photo not taken or
  mono, a TensorRT run that fell back to CUDA, status lines the capture could not read, a layer antialias the runtime
  does not read. A designed fallback that is still a valid reading, such as a comparison that does not hold, stays done.
- Broken: a setting change the layer did not take, a comparison that stopped, a sweep whose result file cannot be read,
  and an answer of no to the test's own question. A full Tune run fails on a stopped comparison as its part run alone
  does, while one the workspace lacks stays left out.
- MR that fell back to VR is no reading of MR in every test: a skipped reading, as Headset VR and MR already read it.
- The Hand timeline reading is sent where the timeline is read, so a check that reads it without saving it reports it.

## Risks / Trade-offs

- Runs that read done before now read incomplete or failed where their own log already said the reading is not valid.
- Present reads a host.log that does not name its present mode as not presented at the next refresh, so an unreadable
  log reads incomplete rather than failed.
