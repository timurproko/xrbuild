## Context

The seven-test split is already present. The old count of 26 questions with named alternatives is stale: the current answer definitions use Yes and No, with two uses of Other (Eye width and Voice microphone). Recovery buttons are actions, not observation answers. The duration table still exempts only the two Tracker tuning sweep tests, which are handled separately.

## Decisions

- Review the engine prompt and what the window actually displays together. Split independently useful observations (for example the VR and MR backgrounds, room and hands in the package, and speech recognition and navigation). Preserve which answer is expected and how the run records or judges it. Use existing machine readings instead of asking the wearer to repeat them. For example, read the browser's Enter prompt from the run rather than combining it with the Wi-Fi draw question. Keep actions as instructions, not extra questions.
- Preserve the existing Prerequisites and run windows. The build remains in Prerequisites; its progress window shows the first useful, redacted reason in the existing warning block. Keep full detail in the job log and a generic message when there is no usable reason. Use failure or incomplete copy on the corresponding result path, never a success cue. Leave success, Close, Retry and Stop behavior in place.
- Keep the existing WebXR Hands `browser` selection and emit that id for its shared browser opening operation too. Do not emit or save an App launch `open` step in this test. Preserve the App launch selection and old saved results.
- Use the same short Wi-Fi instructions through setup, unplug, Wi-Fi-only operation and reconnection. Distinguish the period that needs the USB cable from the test that requires it unplugged. Do not change the transport or add waits.

## Validation

Capture before and after examples from the real components using safe fixtures, including a one-observation question, a package build failure, a failed result and the Wi-Fi instructions. Use the existing answer and duration checks, engine fixtures for observation order and WebXR Hands step attribution, plus the narrowest browser coverage for the warning and result. Run hosted checks first. Compare the windows with the approved layout; no styling or geometry should change.

## Risks

Splitting an observation adds an answer, so check the affected whole-test budgets, not the time for one step. The existing five-minute table is estimated and the two sweep exceptions are outside this change. Use fixture errors rather than building or signing an APK to verify the warning.
