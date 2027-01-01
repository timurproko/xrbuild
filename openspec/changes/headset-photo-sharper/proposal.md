## Why

Photos taken on the Quest with the header's camera button were low quality: the room photo asked the headset for its
default 1440x1440 size, and the VR photo drew each eye at the run's Render scale with no anti-aliasing.

## What Changes

- Every headset photo is taken at the sharper size, with no setting. In MR the request carries a 2160x2160 size, the size
  Quest 3 uses for the wearer's own screenshots; the headset changes nothing else. A photo is kept at whatever size the
  headset returns, and the size asked and got are logged.
- In VR each eye is drawn at 2x the recommended eye size with 4x anti-aliasing, never smaller than the frame the run's
  Render scale gives. When that frame cannot be drawn, the next size down is drawn instead of failing.
- The Headset stereo photos test logs each MR photo's size asked and got, bytes per pixel, JPEG quality table and time, and
  takes one 2880 MR photo on the cable to show whether a larger size adds detail.

## Capabilities

### Modified Capabilities

- `hand-recorder`: the size of a headset photo.

## Impact

`headset-adb.ts`, the headset photo route and service, `xr-eye-capture.ts`, and the Headset stereo photos test.
