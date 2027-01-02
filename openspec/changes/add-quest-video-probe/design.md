## Context

`headset-adb.ts` already drives Meta's capture service for photos. The probe drives the same service for video with
candidate start commands taken from Meta's `metavr` CLI and a published Quest 3 run, and logs which one the Quest
accepts. `headset-video-probe.ts` holds the probe and its one table of candidates, each with its source;
`headset-video-route.ts` validates a request, allocates the media folder and reads playback with the shipped FFmpeg;
`tools/pc-checks/headset-video-check.mjs` runs it inside the existing headset lane code and writes the log from what each
attempt returned.

## Decisions

- The probe never sets a device property, changes pairing or MR/VR behavior, or records the generic Android screen. It
  reads `debug.oculus.capture.is_recording`, the model and the build only.
- A file is the probe's own only if it first appeared while the probe's recording ran. Any other new file is named and left;
  an unknown or busy recorder state refuses the start.
- A clip leaves the Quest only when the recording was confirmed finished, the local copy has the Quest file's size and its
  header reads as a video; otherwise it is kept and named. When the test or run ends, the probe stops its own recording and
  leaves every clip.
- The panel allows the probe only inside its Debug test, one at a time, and puts media in a new folder in that test's own
  result, so deleting the result deletes the clips.
- Playback is what the verified display host's FFmpeg decodes, and size, rate and length come from its FFprobe; without them
  a clip is logged as unverified. The log does not decide an eye or the room: it keeps a frame for a person to look at.
- The five-minute limit counts from Play to the result: each probe receives the time left, and a recording is shortened, and
  logged as such, rather than running past it. A cable pulled mid-recording and Stop during a handoff between clips are
  not exercised and the log says so.
- A stand-in capture service proves command order, ownership rules and log formatting; it proves nothing of real transport or
  firmware, playable footage, passthrough, eye identity or the absence of a prompt. No real Quest was used.
