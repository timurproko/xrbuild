## Context

Voice Assistant's test app drew its speech lines with a `SpeechPanel` in the test app. The speech controller keeps one
snapshot (state, models, words, language, result) and the assistant keeps a waiting question or proposal. The approved
plan for the second round has a voice pill that any app places under its panel.

## Goals / Non-Goals

**Goals:**

- One pill in the library, drawn with UI Kit parts, that the test app uses in place of its speech panel.
- Each state is a value of a pure function of the speech snapshot and the settings, so a test reads it without a browser.
- A button on the pill runs what saying its words would run.

**Non-Goals:**

- Dictation into a text field and the text field itself, which another change builds.
- New settings: the pill follows Listening, Captions, Action feedback and When unsure as they are.

## Decisions

- **The view is data.** `pillView` maps the snapshot, the settings, the question the assistant waits on, the field that takes
  dictation and the age of the result to a mode, its words and its answers.
- **Answers say their words.** A choice says its label, Yes and No say yes and no, and Cancel drops the question through
  `VoiceAssistant.dismiss`, so no second path runs a command.
- **The level is read, not subscribed to.** `SpeechController.level` changes with every audio chunk, so the pill reads it each
  frame instead of re-rendering the snapshot.
- **A subpath export.** `@app/voice-assistant/pill` keeps the library entry free of the UI Kit and three.js code.

## Risks / Trade-offs

- The pill keeps the approved preview's dark body in every theme; only its buttons follow the theme.
