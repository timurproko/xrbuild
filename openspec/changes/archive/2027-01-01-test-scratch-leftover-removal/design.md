# Design

## Context

The test runner creates one marked run folder `r-<6>` per command below its scratch parent and removes it at the end. A killed command leaves its run behind, and a test run without the runner creates its `<prefix>-<6>` folders directly in the fallback `%ProgramData%\XRBuild\s`. Workflow scratch (`DELIVERY_SCRATCH`) and an explicit `XRB_TEST_ROOT` have owners that age them; the fallback has none. On one development PC the fallback had gathered several hundred runs and test folders, about 7 GiB, over two weeks.

## Decisions

### Sweep only the Windows fallback, at each run

The runner starts the sweep right after it created its own run, only when the parent is the fallback and only on Windows. It runs alongside the tests. A run whose work ends within 10 seconds of its start waits for the sweep until then; at the end of the run the sweep is stopped, and what is left waits for the next run. A stopped sweep leaves at most one claimed folder, which the next sweep removes first.

### Remove only with positive evidence

A folder goes only when all of these hold:
- a marked run belongs to this user, was not kept on request, and none of its recorded processes runs;
- nothing below it was created or written for 15 minutes (a marked run) or a day (an unmarked test folder, or a run whose marker its own failed removal took), longer than any test deadline;
- no running process names it on its command line, such as a browser's `--user-data-dir`;
- it can be renamed to `.xrb-removing-<pid>-<name>`: Windows refuses that while a file in it is open or a process works in it, and the rename also claims it, so two runs starting together never remove the same folder.

A process id Windows refuses to open for this user is looked up in a snapshot of running processes: an exited process whose handle another program still holds refuses to open, yet no longer runs. Links and files are never followed or removed.

### Keep the marker last

A run's own removal deletes its marker only after everything else in it was removed. A run that could not be removed stays recognizable, with the processes it recorded, instead of turning into an unmarked folder that waits a day.

### Preview profiles

When the started browser exits, the panel ends every process whose command line names the profile, waits up to 10 seconds for them to exit (their open files keep the profile), then removes the profile with two retries. A failure writes one panel log line naming the profile folder. Each later launch lists the `xr-build-preview-<uuid>` folders in the profile root, leaves out this panel's own, reads which ones running processes name, and removes the rest. The folders are listed before the processes are read, so a browser started meanwhile is seen with its profile; when the processes cannot be read, nothing is removed.

## Non-goals

No sweep of workflow scratch or an explicit `XRB_TEST_ROOT`, no change to the explicit wipe command's rules, and no ending of processes the runner did not start.
