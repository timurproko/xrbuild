## 1. Host copy-to-vblank delay

- [x] 1.1 Note each page copy, match its first Present and the vblank that showed it from DXGI frame statistics, and keep the median of 64 delays.
- [x] 1.2 Send the median, the sample count, whether the host starts frames and the newest four copy times as channel message 26 after every presented frame.
- [x] 1.3 Add the median to the page painted log line, cover the meter in host tests and move the reviewed prerequisite producer pin.

## 2. Measured display lead on the page

- [x] 2.1 Decode message 26 on the host channel and announce it.
- [x] 2.2 Match each draw to its copy, keep the median sample-to-copy share, and set the lead from it, the host's delay and 8 ms of scan-out, with `displayLatencyMs` as the fallback.
- [x] 2.3 Predict hands to the lead at each draw outside WebXR.

## 3. Hands window follows the display lead

- [x] 3.1 Add `HandInput.displayLeadMs` and move the late-pose window, its ceiling, the coast fade, the grace expiry, the glide and `interpolate` by the lead beyond 8 ms.
- [x] 3.2 Pass each draw's lead to the hand source's input and its viewer copies, and check a 1 m/s hand, a late pose, a coasting hand and the glide at a 69 ms lead.

## 4. Eye pose prediction

- [x] 4.1 Filter each eye message once at its poll time and predict each eye to the display time from its low-passed velocity, gated by speed and capped at 100 ms.
- [x] 4.2 Leave stale poses and WebXR sessions unpredicted, and document the lead, the eye prediction and the log line.
