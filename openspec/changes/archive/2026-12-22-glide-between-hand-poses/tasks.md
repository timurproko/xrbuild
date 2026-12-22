## 1. A new pose glides in

- [x] 1.1 Record the display time of each `sample` and read the drawn joints before a pose changes the track.
- [x] 1.2 Fade the difference to the pose's own look-ahead over one capture interval, limited to twice the joint's movement.
- [x] 1.3 Add `HandInput.expire` and use it where the Smoothing-place stage drops lost hands.
- [x] 1.4 Replay test at tracking 28 fps and an exact test of the glide.

## 2. A late pose slows the hand later

- [x] 2.1 Hold full speed until the pose is half an interval overdue, fade over one interval, ceiling 150 ms.
- [x] 2.2 Exact test of the hold and the limit; update the coasting test, the README and the hands document.
