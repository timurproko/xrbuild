## Why

The Voice Assistant test app shows what the voice is doing with a plain speech panel: a status line, the words heard and a
result line. Any app that uses Voice Assistant needs the same finished surface under its panel, so the pill is a part of
the library and the test app is its first user.

## What Changes

- Voice Assistant exports a voice pill (`@app/voice-assistant/pill`) that an app places under its panel. It is drawn with
  UI Kit parts and follows the app's theme for its buttons.
- The pill shows a microphone button with a state ring (listening, paused, push to talk idle, hearing, working, blocked),
  waveform bars from the live input level, one caption line that follows Captions, a result chip, a language chip, a
  loading bar, the blocked hint and the writing hint.
- When unsure, the pill follows When unsure: Ask grows it with the question and a button for each choice and Cancel; Show
  asks "Do this? ..." with Yes and No; Nothing shows no question.
- The speech controller reports the input level, a proposal keeps what it would do, and the assistant can drop a waiting
  question (Cancel).
- The test app uses the pill in place of its speech panel.

## Capabilities

### Modified Capabilities

- `app-components`: The Voice Assistant library offers the voice pill.

## Impact

`embedded/projects/core/voice-assistant`: a new `pill` folder, the speech controller, the assistant, the test app scene and
its tests.
