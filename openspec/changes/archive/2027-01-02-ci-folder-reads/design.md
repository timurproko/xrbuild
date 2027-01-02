# Design

## Context

The shared planner selects a test in a pull request's first run when a changed file matches one of its `reads` globs. A test that reads repository folders without importing them had no such entry, so a change there never ran it.

## Decisions

- Each folder-reading test has a `reads` entry with the paths it reads; a test that lists only its own scratch folders has an empty list. The planner rejects a plan that leaves one out.
- A whole job reached only through reads counts its measured `duration_seconds` against the first-run limit. The Node tests job declares its measured duration.
- A reads test that the Node tests job would cover moves out of that job's covers and runs in the Name guard job, which already runs on every pull request. Its rule and limits stay as they are.

## Risks

- Every pull request now runs the moved tests, about ten seconds in total on the Name guard job.
- The Name guard job runs on Linux while the Node tests job ran on Windows; a test that depends on Windows would fail there and show in that job.
