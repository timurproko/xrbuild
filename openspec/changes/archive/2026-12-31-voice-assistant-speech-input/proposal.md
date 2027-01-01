# Proposal

## Why

Voice Assistant runs checked actions from typed sentences. People should be able to say them: speak to an app, see the words as they are heard, and see what the app did, in five languages, without a cloud service.

## What Changes

- Capture the microphone at 16 kHz with an AudioWorklet and recognise speech with TinyASR and TinyLID (WebAssembly, in two Web Workers). Only a finished sentence reaches the assistant; words still being corrected are shown but never run.
- Add Continuous and Push to talk listening, started by a microphone button, the V key and a `push-to-talk` entry in `controllerActions`. Continuous starts with the app when Voice is on.
- Detect the language among the chosen languages, keep the last language for short phrases, refuse a language that is turned off, and honour a fixed Spoken language.
- Separate dictation from commands: with a text control focused, sentences fill it and "done" gives the voice back to commands.
- Add the settings Voice, Listening, Captions, Action feedback, Languages, Spoken language and Speech accuracy to the App card, with their approved defaults.
- Draw Captions (Live, Final, Off) and Action feedback in the two-state test app with UI Kit's existing controls: listening state, words heard, language, result, a mark on the control that changed and a button for each clarification choice.
- Publish the Debug topics Voice and Voice timing through `runtime.debug`; words are published only when Keep transcripts in logs is on.
- Handle a refused, missing, busy or unsupported microphone with a plain message.
- Fetch the speech runtime and models from their public hosts and check each file against a pinned SHA-256.

## Capabilities

### Modified Capabilities

- `voice-assistant`: speech input, language handling, dictation boundary, captions and feedback, Debug topics, microphone failures.

## Impact

- `embedded/projects/core/voice-assistant` only, plus its app manifest. UI Kit, `@app/runtime`, the native host and the panel are unchanged.
- Recorded test speech (WAV files made with neural voices) is committed beside the tests; the models are never committed.
