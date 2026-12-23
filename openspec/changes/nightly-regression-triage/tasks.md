# Tasks

## 1. Evidence in triage

- [ ] 1.1 Parse the failing tests block from each failed job's log and list every file, line and test name per job; verify the 2026-12-23 Host build failure is named.
- [ ] 1.2 Keep the last 40 log lines of each failing job and link the run and job logs; verify the pull request body carries the names and lines.
- [ ] 1.3 List the first-parent merges on main since the last green nightly; verify the list is empty when no merge landed.

## 2. Bisect

- [ ] 2.1 Bisect up to five failing test files between the last green nightly and the failing commit, one file at a time, in a Windows job bounded to 40 minutes; verify a seeded fixture repository names its first bad commit.
- [ ] 2.2 Report an inconclusive bisect when a file does not reproduce at both ends or the deadline passes; verify the comment says which.

## 3. Failed-tests artifacts

- [ ] 3.1 Write and upload `failed-tests.json` from every failing test job; verify the runner's recorded failures reach the record.

## 4. Enable and prove

- [ ] 4.1 After merge, enable the Nightly triage workflow through the API; verify it reads enabled.
- [ ] 4.2 Dispatch triage against the 2026-12-23 failed scheduled run and show the draft pull request body; verify it names the failing test and carries the log lines.
