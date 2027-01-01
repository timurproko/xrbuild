## Why

The capture slot could take a photo or record Hands but not video; the person asked to choose Photo or Video from its menu, with a stereo source recorded as one eye, to keep files small.

## What Changes

- The capture slot's menu gains Video. Recording uses the same video-camera glyph, pressed red, and stops on the next press.
- The native host records the app's own picture on Desktop and Station through FFmpeg on the GPU into a fragmented MP4 (H.264, HEVC or AV1, chosen in the Recorder's new Video format setting; only formats this PC's GPU records are offered), bounded and recoverable.
- A stereo run records its left eye alone at capture time, never both eyes with a later crop; a video has one Save… command and no Compare, eye switch, per-eye export or Stereo mark. Photos and Hands keep their eye choices.
- Video tiles show the Video camera top right and the length bottom right; Browser and Headset video stay off, each saying why.
- Debug Tests' recorder check gains a Video part.

## Impact

Affects `hand-recorder`, the screenshots routes, the Recordings drawer, the native host and `tools/pc-checks`.
