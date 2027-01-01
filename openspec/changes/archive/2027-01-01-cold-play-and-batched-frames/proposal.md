## Why

Play on a cold 22 MB JSON hands take took about 0.6 to 0.7 s to send its first input to a running app, above the 0.5 s goal, and
the Hands viewer was sent a very large recording in one response, which could stall the panel while it decoded.

## What Changes

- Play's preflight judges each event already parsed from the verified file with the shared codec's own checks, without copying
  a result it discards. Delivery still hands each event out as an owned copy, and every refusal stays.
- A recording whose frame table is larger than 4 MiB is sent to the viewer in parts of at most 1 MiB, cut from the one build the
  first answer named, over the same extension request. Ordinary recordings are answered whole, as before.
- Saved files and replay into apps are unchanged.

## Capabilities

### Modified Capabilities

- `input-recording-storage`: first Play target and bounded delivery of large frame tables.

## Impact

Affects the shared recorded-input codec (a new `check` method beside `event`), Play's preflight, the Recorder's skeleton
route and the Recordings viewer's table loader.
