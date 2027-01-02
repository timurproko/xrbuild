## Why

The Apps page marked missing voice models with warning dots on several tabs and a yellow Prerequisite label, and a run
started without them opened an error window. Any library can need something on the computer before its app runs, so one
plain declaration should let the panel hold Play, show where to get it ready and refuse the run, with no panel code that
names the library.

## What Changes

- A library may list `componentLibrary.required` items, each with an id XR Build checks, a label and the small tab that
  draws it. While one is not ready, Play is disabled with a tooltip naming it and where it is, that small tab and the
  library's tab show a warning dot, and the server refuses a run or preview; the page then opens the small tab instead of
  an error window.
- On a headset platform, a microphone chosen on this computer no longer reads not connected or puts a warning dot on
  Audio.
- Voice Assistant adds a Models small tab for its voice models, which leave Performance: amber with Download while
  missing, progress while downloading, green with their sizes and the folder button once present.
- Questions that download or install and accept terms say so in one sentence with the terms linked in it, show the rest
  in a log block and name the primary button for the action. The Android platform-tools question is unchanged.
- The status bar reads `Downloading 71%` during a voice model download; its tooltip and Jobs keep the full name.
- Debug Tests Prerequisites rows show the name on the left and the button, then one state badge, at the right; a row
  waiting for its button reads an amber Not ready, a failure's reason shows under the row, and long names and details
  wrap at narrow widths.

## Capabilities

### Modified Capabilities

- `app-library-parameters`: A library can declare items required before its app runs, and a headset marks no computer
  microphone as not connected.
- `voice-assistant`: Voice models live in a Models small tab, and Play waits for them.
- `control-panel`: A short status bar label for downloads, and one shape for questions that accept terms.
- `debug-module`: The Prerequisites row layout and its Not ready badge.

## Impact

The runtime's component settings types and checks, the control panel's run admission and a `required-items` route, the
Apps page's run dock, App card, voice models section, questions and status bar, the Debug Tests Prerequisites rows,
Voice Assistant's settings and `app.json`, and `docs/app-components.md`.
