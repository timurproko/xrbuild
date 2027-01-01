## Why

A Debug Tests run spread its files over two folders under the app's local data, with program files beside the log, so
a person looking for one run's logs had to search. The Recorder photo and Hands test kept whether its photo and take
opened again only in its log, so report.json could read recorded for a take that never opened. Every state read
reloaded every saved result from disk while a test ran, and the Quest connection test left the last answer's text on
screen through its timed Cable waits.

## What Changes

- Each run keeps report.json, its logs and every other file in `<user folder>/.xrbuild/diagnostics/<test>/<run>/`.
  Program files exist only while the run is active. Earlier runs move there once; a file that cannot move stays
  readable where it was, and the emptied earlier folders are removed.
- The folder button of each saved file opens that run's folder; the Debug Tests log names it from `%USERPROFILE%`.
- The Recorder photo and Hands test, the WebXR Hands recording test and the hand timeline export write their results
  into report.json as readings; a photo or take not stored or not opened again, a lane that drew nothing or a missing
  timeline export makes the outcome incomplete. The log rounds a take's length and calls the read-back samples preview
  samples.
- Saved results load only when the saved index changes, so a state read while a test runs does not read them again.
- Each timed wait of the Quest connection test names the observation in progress and its length.

## Impact

Affects `debug-module` (Results, the diagnostic folder and its one-time move) and `pc-checks` (the Recorder, WebXR
Hands and Quest connection checks). Existing report references keep resolving; the report format gains fields only.
