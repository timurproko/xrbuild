## Why

After a Hands take ended and was saved, the header's capture button stayed pressed and its time kept counting, so
pressing it again did nothing and no photo or take could start until XR Build restarted. The Recorder keeps the last
take after saving it, and the button read any kept take as a take still recording. The same reading stopped Debug
Tests from ending captures and misled two PC checks. The header's recording status also showed the word Recording with
the time, and a photo being saved showed a green Saving.

## What Changes

- A take counts as running only while it is arming, recording or saving. Once saved, the capture button is ready
  again whichever way the take ended: the button, Max, the app stopping or the headset going to sleep.
- The header's time stops with the take: it counts only while recording and holds while the target is paused.
- Each ended take adds one line to Logs with its id, why it ended, its length and its partial reason. A new optional
  `panelActivityV1` extension capability lets an extension service add such a line.
- While a take records, the run status shows only the red counter in the form 00:00, in equal-width digits; an hour or
  more reads 1:00:00. Screen readers and the tooltip still read Recording with the time.
- Saving a take or a photo shows Saving in the same red, then the run's own status returns.
- Debug Tests and the PC checks stop only a take still arming or recording.

## Impact

Affects `hand-recorder` (its header button and run status), the shared run status slot that extensions write to, the
panel's extension capabilities and Logs, Debug Tests' capture cleanup, and the Browser and Recordings PC checks.
