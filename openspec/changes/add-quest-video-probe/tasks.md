## 1. Probe

- [x] 1.1 The probe tries the start commands in order, logs each command's source and bounded answer, confirms, stops, copies and reads only its own clips
- [x] 1.2 A clip is removed from the Quest only after confirmed finish, a size-verified copy and a readable video header; otherwise it is kept and named
- [x] 1.3 The probe ends with its test: it stops its own recording and leaves every clip
- [x] 1.4 Test: the stand-in service covers a refused start, silence, an earlier recording, another capture's file, cap and rollover by file, Stop near the cap, a refused Stop, a growing file, an unplayable file, a failed copy, a test that ends, a seen and unseen link drop, and a lost link

## 2. Debug Tests

- [x] 2.1 Five Headset video probe tests, each within five minutes from Play, with the Wi-Fi tests needing no cable
- [x] 2.2 The log says each attempt, file, playback, prompt outcome and what was not exercised, and classifies faults and gaps per clip
- [x] 2.3 Test: a refusal, no clip, a kept copy or unverified playback is incomplete, and a corrupt clip or a headset that keeps recording fails

## 3. Real Quest

- [ ] 3.1 The team reads the saved results of Cable and Wi-Fi on a Quest, then the other three tests only if those clips record
