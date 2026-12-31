# Tasks

## 1. Speech pipeline

- [x] 1.1 Capture 16 kHz audio and run TinyASR and TinyLID in workers with checked files; tests run recorded speech through the real recogniser.
- [x] 1.2 Detect language among the chosen languages, refuse languages that are off and honour a fixed Spoken language; tests cover five languages.
- [x] 1.3 Add Continuous and Push to talk, one action per finished sentence and the dictation boundary; tests cover each.
- [x] 1.4 Handle a refused, missing or busy microphone; tests cover each reason.

## 2. Settings, captions and feedback

- [x] 2.1 Add the seven settings and the `push-to-talk` controller action to the manifest; tests read the manifest.
- [x] 2.2 Draw captions, listening state, result, highlight and clarification buttons in the test app.
- [x] 2.3 Publish the Debug topics Voice and Voice timing.
- [x] 2.4 Add a Microphone device-list setting, drawn by the panel as a dropdown; tests cover saving, listing, an unplugged choice and switching live.

## 3. Measurement

- [x] 3.1 Measure word error and latency per language and assert a bar in a test.
