## 1. Governor and pacer

- [x] 1.1 Count a Tracking value above 58 fps as reached at 58 fps in the governor and the pacer.
- [x] 1.2 Measure a per-input baseline and judge cuts on 3 s windows against it.
- [x] 1.3 Guard following with the clock's baseline, start frames at hand publication and recheck every 15 s.

## 2. Tooltips and docs

- [x] 2.1 Reword the Render and Tracking tooltips and name tracking readings in fps.
- [x] 2.2 Update the frame-rate governor section of the debug guide.

## 3. Tests

- [x] 3.1 Test Sync on against Sync off with a proxy tracker on a shared GPU.
- [x] 3.2 Test the baseline, the 58 fps rule and the following guard.
