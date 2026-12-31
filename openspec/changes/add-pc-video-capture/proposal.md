## Why

The run bar's capture slot could take a photo or record Hands but not video. The person asked to choose Photo or Video from
the slot's context menu, with a stereo source recorded so one eye can be seen, on Desktop and Browser and ideally the
headset.

## What Changes

- The capture slot's menu gains Video. Recording uses the same video-camera glyph, pressed red, and stops on the next press.
- The native host records the app's own picture on Desktop and Station through FFmpeg on the GPU into a fragmented MP4 (H.264, HEVC or AV1, chosen in the Recorder's new Video format setting; only formats this PC's GPU records are offered), bounded and recoverable.
- A side-by-side stereo clip keeps both eyes in one timeline; the drawer and viewer show one eye by default, with a
  Left, Right and Compare switch, and each eye saves as its own MP4 in the same format, cropped and re-encoded with the shipped FFmpeg.
- The Recordings drawer lists video tiles with the Video camera top right, Stereo bottom left and the length bottom right.
- Browser and Headset video stay off, each saying why, until a verified route exists.
- Debug Tests' recorder check gains a Video part.

## Impact

Affects `hand-recorder`, the control panel's screenshots routes and Recordings drawer, the native host's presenter and
`tools/pc-checks`.
