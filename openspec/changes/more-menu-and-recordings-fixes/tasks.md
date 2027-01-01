## 1. More menu hover text

- [x] 1.1 Rebuild and Restart in the status bar's More menu show hover text only for a reason, and the status bar browser test hovers both rows to show no tooltip comes

## 2. No media sync note

- [x] 2.1 Recordings shows no media sync note or Got it, and keeps no saved Got it state
- [x] 2.2 The panel reads no media sync after a headset photo, and Headset stereo photos logs no media sync and asks no gallery question; their tests and docs go with them

## 3. Hands takes named after their app

- [x] 3.1 The run's capture target carries the app's name, and the Recorder saves a take with it, keeping Untitled take without an app; the Recorder browser test reads a saved take's name

## 4. Debug test dialog layout

- [x] 4.1 The running test dialog's title takes the header's full width, with the step count at the left under it and Running at the right; the dialog layout browser test reads both edges
- [x] 4.2 The dialog holds only the answers, Other and Record; Stop and Next step sit in the page header's run control, Next step disabled in place while the step cannot move on and hidden between tests; the dialog browser test reads the title's full width with the longest step name, a header browser test presses both by keyboard in every test state, and the Design gallery shows App launch, the longest step name and the run control

## 5. Debug test step results

- [x] 5.1 Each step in the Tests list shows the outcome of the newest result that reached it on the chosen platform and app, selected or not, from the saved results; a unit test reads the labels from real saved runs and a browser test reads them across selection, reload and a deletion

## 6. Questions

- [x] 6.1 The dialog shows every question in its own words; every Debug test's question is short, and a unit test scans them all
- [x] 6.2 Hand appearance asks by the preset: Meta hands, Same and Different for a mesh, bones for a skeleton with not applicable, missing after a No; engine tests cover both presets

## 7. Look

- [x] 7.1 Substep dots are round and the same size, current in the interactive colour and done quieter; the dialog browser test reads their size and colours
- [x] 7.2 The empty Results note has the card's side padding on every side; the shared empty note takes no margin, and a browser test reads the four spaces

## 8. Results ZIP

- [x] 8.1 A run's report offers its ZIP as the only file row and its closed row has Copy left of Delete; browser tests copy the ZIP from both, and the Windows paste test pastes it
