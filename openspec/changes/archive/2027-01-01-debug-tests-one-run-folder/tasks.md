# Tasks

## 1. One folder per run

- [x] 1.1 Keep each Debug Tests run's report, logs and files in `.xrbuild/diagnostics/<test>/<run>/` under the person's folder, remove program files once finalized, move earlier runs there once and open that folder from each file's folder button.

## 2. Recorder results in report.json

- [x] 2.1 Write the Recorder photo and Hands, WebXR Hands and hand timeline results into report.json, count a missing one as incomplete, and round take lengths and name preview samples in the log.

## 3. Lighter state reads

- [x] 3.1 Load saved results only when the saved index changes, so a state read while a test runs does not reload them.

## 4. Cable wait status

- [x] 4.1 Show the Quest connection test's current observation and its length during each timed wait.
