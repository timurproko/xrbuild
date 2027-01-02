## 1. Probe

- [x] 1.1 The probe tries the start commands in order, logs each command's source and bounded answer, confirms the recording, stops it, copies and reads only its own clip
- [x] 1.2 The probe deletes nothing on the Quest; it sends Stop only for a recording it started and saw recording, and refuses to start when the recorder is busy or cannot be read
- [x] 1.3 The probe ends with its test, its Play deadline and its request: it stops its own recording and leaves the clip, and the test's hold waits for that
- [x] 1.4 Test: the stand-in service covers a refused start, silence, an earlier recording, an unreadable recorder, another capture's file, a refused Stop, a growing file, an unplayable file, a failed copy and a test that ends; the panel's Stop path ends a running probe

## 2. Debug Tests

- [x] 2.1 Two Headset video probe tests, Cable and Wi-Fi, ending at the Play deadline, with the Wi-Fi test needing no cable
- [x] 2.2 The log writes each clip's attempt as it ends, names the clips the prompt answer covers and what was not exercised, and classifies faults and gaps per clip
- [x] 2.3 Test: a refusal, no clip or unverified playback is incomplete, and a corrupt clip or a headset that keeps recording fails

## 3. Real Quest

- [ ] 3.1 The team reads the saved results of Cable and Wi-Fi on a Quest
