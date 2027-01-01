## Context

The Debug Test window drew a bold second title, a Running pill and dots for only some tests.

## Decisions

- One window component draws every test; the test name, step title, step count with dots, and one status line are its only rows.
- Every check's substeps tracker reports one row for the whole test with the current step's range, so the window can hide all but the current step's dots when the row does not fit.
- A finished run stays in the history, and the workspace shows its result screen until Close.
