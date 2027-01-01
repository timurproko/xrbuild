## 1. Split tests and Quest connection

- [x] 1.1 A split test runs only its own steps of its family with the family's runner, substeps and Prerequisites, and no other test changes number
- [x] 1.2 Quest connection is two tests, Cable, and Wi-Fi with Cable after Wi-Fi, and leaves the over-limit list
- [x] 1.3 Test: a family's tests run each of its steps once in order, and each connection test draws its own row of dots

## 2. Play on a sleeping headset

- [ ] 2.1 The off-head wait with the app open ends once adb reads the Quest asleep and a minute has passed, and waits at most 3 minutes
- [ ] 2.2 Test: the wait ends at a minute when the Quest reads asleep, and the test leaves the over-limit list

## 3. Live Pointer and Input

- [ ] 3.1 Live Pointer and Input is two tests, Live Pointer, and Realistic models with Live Input, and leaves the over-limit list
- [ ] 3.2 Test: All steps of Realistic models with Live Input asks only its two steps' questions

## 4. Headset Render variants

- [ ] 4.1 Headset Render variants is two tests, Anti-aliasing with Render scale, and Foveation, each with its own waits, and leaves the list
- [ ] 4.2 Test: each Render test runs and counts only its own variants

## 5. Hand shake by speed

- [ ] 5.1 Hand shake by speed is two tests, Sync and Smoothing, and only Smoothing needs the Smoothing layer
- [ ] 5.2 Test: each shake test runs only its own variants

## 6. Turn wait, the kept recording and the question before closing

- [ ] 6.1 Turn wait is two tests, TensorRT and CUDA, each replaying the newest kept Camera recording listed under Prerequisites
- [ ] 6.2 Camera recording, Turn wait and Tracker tuning ask before closing an app running at Play, and No ends the test with the app open
- [ ] 6.3 Test: a replay without a kept recording stops before Play, and No keeps the running app open

## 7. Tracker tuning

- [ ] 7.1 Tracker tuning is one test per engine for fresh frames and for the sweep settings, each replaying the kept recording
- [ ] 7.2 Test: each Tracker tuning test replays the kept recording once with its own command and engine

