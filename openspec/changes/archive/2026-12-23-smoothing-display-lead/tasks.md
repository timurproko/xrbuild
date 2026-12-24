## 1. Display lead on the correction sample

- [x] 1.1 Add the optional `displayLeadMs` to the correction sample request and send it from the stage when the hand source gives one.
- [x] 1.2 Pass the hand source's display lead to the Smoothing-place stage on every display sample.

## 2. Smoothing's limit follows the lead

- [x] 2.1 Move Smoothing's Prediction limit later by the lead beyond 8 ms, through one shared shift function that the SDK's hand input also uses.
- [x] 2.2 Check a 1 m/s hand and a too-old pose at a 69 ms lead through the hand source, and unchanged joints at 8 ms, a shorter lead and none on the rig recording.

## 3. Smoothing glides a new pose in

- [x] 3.1 Move the filter's glide rule into one shared module, served with the panel's SDK.
- [x] 3.2 Glide each new Smoothing pose in from its newest sample by that rule, with Smoothing's own measured interval.
- [x] 3.3 Replay the PC's own timing with Smoothing on at a 69 ms lead and check its steps are as even as the filter's.

## 4. Docs

- [x] 4.1 Update the Prediction hint, the hands guide, the correction plugin contract and the Smoothing results page.
