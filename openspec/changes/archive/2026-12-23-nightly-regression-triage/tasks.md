# Tasks

## 1. Evidence in triage

- [x] 1.1 Parse the failing tests block from each failed job's log and list every file, line and test name per job; verify the 2026-12-23 Host build failure is named.
- [x] 1.2 Keep the last 40 log lines of each failing job and link the run and job logs; verify the pull request body carries the names and lines.
- [x] 1.3 List the first-parent merges on main since the last green nightly; verify the list is empty when no merge landed.

## 2. Bisect

- [x] 2.1 Bisect up to five failing test files between the last green nightly and the failing commit, one file at a time, in a Windows job bounded to 40 minutes; verify a seeded fixture repository names its first bad commit.
- [x] 2.2 Report an inconclusive bisect when a file does not reproduce at both ends or the deadline passes; verify the comment says which.

## 3. Failed-tests artifacts

- [x] 3.1 Write and upload `failed-tests.json` from every failing test job; verify the runner's recorded failures reach the record.

## After merge

These steps need the merged workflow on main, so they are not checklist items for this change.

- Enable the Nightly triage workflow through the API and check that it reads enabled.
- Dispatch triage against the 2026-12-23 failed scheduled run and check that the draft pull request body names the failing test and carries its log lines.
