## Why

The Quest's capture service may sync each photo or video to the wearer's Meta account. Meta's pages do not say whether that
happens for captures XR Build starts over adb, or what removing the headset's file does to the account copy. People should
know when their headset keeps a copy, and the captain's Quest should settle the question through an existing test.

## What Changes

- After each capture-service photo, XR Build reads the headset's log, read-only, for the service's media sync line and its
  `media_sync_*` and `auto_sync_*` events, and returns only fixed words: the setting (on, off or unread), event names, seconds
  after the photo and whether each came before or after XR Build removed the headset's file.
- The Headset stereo photos test logs one `Media sync:` line under each capture-service photo, re-reads the whole window at the
  end for late uploads, adds a summary and, only when an upload was logged, asks once whether the MR photo is still at
  meta.com/gallery. No headset setting is changed.
- After a headset capture read as sync on, Recordings shows once, as a warning with Got it, that the headset keeps a copy in the
  person's Meta account. Got it is saved on this PC. No note when sync reads off or unread.
- The reading is exported so a later video capture can call it after the recording stops.

## Capabilities

### Modified Capabilities

- `pc-checks`: Headset stereo photos logs media sync per photo, a summary and the gallery question.
- `hand-recorder`: Recordings tells the person once that the headset keeps a copy in their Meta account.

## Impact

Control panel headset adb handling, the screenshot service and routes, the Recordings drawer, the Headset stereo photos test
and docs/pc-checks.md. Video capture is later work that calls the exported reading.
