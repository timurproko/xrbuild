## Context

Debug Tests kept shareable files under `%LOCALAPPDATA%/XRBuild/diagnostics/test-runs/<run>/` and local-only files,
the journal and the copy reservation under `test-captures/<run>/`, with one index in each root. Results read each
run's journal and listed both folders on every state read, which the page polls while a test runs.

## Goals / Non-Goals

One folder per run under the person's own `.xrbuild` folder, resolved through the shared path code, with Results,
Delete, recovery, retention (100 runs, 30 days), report references and the run ZIP working as before. No change to
what is shareable, to how a check runs, or to the intervals and verdicts of the Quest connection test.

## Decisions

- The root holds `source.json`, the shareable `index.json` and a local-only `local-index.json` with each finalized run
  as Results shows it, so Results reads two files instead of one journal per run. The shareable/private split is kept
  by the index and by file name, not by folder.
- The run folder is `<test id>/<run id>`; the test id is the catalog id Cases shows. Journal, evidence and copy
  reservation live there while the run is active and are removed once it is finalized; an interrupted run is still
  recovered from them.
- The earlier layout moves once, under the earlier root's lock: each indexed run's files are renamed (copied across
  volumes) into the new folder, the earlier source is adopted so references keep resolving, and a file whose name is
  taken stays where it was with its location recorded, readable and removed with its run. Only a real launch names
  the earlier root, so tests never touch a person's data.
- Saved results are cached by the two index files' identity, size and modification time; any archive writing either
  file changes that stamp, so Results follows a finished or deleted run from any panel.
- Recorder readings are the checks' own results (stored, opened again, size or length, reason); the panel keeps only
  their finite fields and a scrubbed reason of at most 200 characters.

## Risks / Trade-offs

A run whose file could not move keeps one file in the earlier folder until it is deleted or expires. The move runs
once per root; a second panel holding the earlier lock skips it until the next start.
