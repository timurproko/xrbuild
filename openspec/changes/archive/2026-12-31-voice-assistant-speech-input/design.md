# Design

## Context

The speech pipeline feeds sentences to the existing assistant; it adds no new way to run actions.

## Decisions

- **Single-threaded WebAssembly.** The threaded build needs cross-origin isolation, which app pages do not have.
- **One controller, serialised.** `SpeechController` runs audio, language checks and the end of a turn one after another over small ports (recogniser, language identification, microphone), so a worker engine and an in-process engine behave the same and tests use the real recogniser.
- **Language by TinyLID's own speech detector.** TinyLID is unreliable on short phrases and confuses Russian with Kyrgyz and Belarusian. Its detector selects the speech, its restriction gives an unlisted close language's share to the nearest chosen one, and relatives of a chosen language are never called "another language". A turn starts in the last language; when TinyLID is sure of another, the turn's audio is recognised again in it.
- **Quiet ends a turn.** TinyASR sometimes reports no end of turn after a pause, especially after a replay, so 1.6 s without a changed word ends it.
- **Virtual clock.** The module's clock is seconds of audio pushed, so results never depend on machine speed.
- **Only finished sentences act.** Partial words never reach the assistant.
- **No new UI Kit control.** Captions and feedback use buttons and labels UI Kit has; the highlight is the control's own status line.

## Risks

TinyLID is weak on very short phrases; measured word error, language accuracy and latency per language are in the pull request. Microphone use in Desktop runs needs a host grant that another change provides.
