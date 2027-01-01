## Why

A saved hand take is pretty-printed JSON: a minute of two Headset hands is about 50 MB and a minute on Desktop about 17 MB. Opening, copying and replaying that is slow and the files are far larger than the information they hold.

## What Changes

- New takes are written as a binary take file, extension `.xrtake`, container version 4. It has a JSON head, one-second deflate chunks with checksums, and a chunk index.
- Capture positions are stored as float32 and read back equal to the captured float32 value; nothing else is dropped.
- The writer appends and syncs each finished chunk, so the take file is its own journal: a killed take keeps every complete chunk and a restart publishes it. New takes have no `.partial` journal folder.
- `openRecording` reads `.xrtake` through the existing interface; JSON v3, v2 and `.hands` takes stay readable and are never converted.
- First Play of a new take starts within 0.5 s, and the recorded-input copy that judges each replayed event is cheaper.

## Impact

- Affected spec: `input-recording-storage`.
- Affected code: the hand-recorder plugin (writer, reader, codec, recovery, library) and `recordedInputCopy` in the runtime.
- Documentation: `docs/recorded-input.md`.
