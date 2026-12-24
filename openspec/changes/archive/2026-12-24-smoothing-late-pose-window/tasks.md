## 1. One late-pose window

- [x] 1.1 Move the hand filter's late-pose window and its timing constants into one shared module, served with the panel's SDK, and call it from the filter.

## 2. Smoothing follows the window

- [x] 2.1 Measure Smoothing's capture-to-arrival delay and predict its draws and its glide's start through the window, with Prediction as the floor.
- [x] 2.2 Check that a pose far past its window stops at the window's limit at tracking 60 and 30 fps, and that Smoothing trails no more than the filter at tracking about 31 and 26 fps in the PC timing replay.

## 3. Docs

- [x] 3.1 Update the Prediction hint, the hands guide, the correction plugin contract and the Smoothing results page.
