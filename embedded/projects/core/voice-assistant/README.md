# Voice Assistant

A library app that turns a typed or spoken sentence into checked actions on the controls an app really shows.

## Using it in an app

1. Add `"@app/voice-assistant": "workspace:*"` to the app's `package.json` and a `bundled:voice-assistant` entry to
   `componentLibraries` in its `app.json`. An app without both loads none of this code.
2. Wrap the scene in `VoiceAssistantProvider`. Register each control with `useVoiceControl({ id, kind, label, … })` and
   each custom action with `useVoiceAction`. `@app/voice-assistant/ui-kit` has adapters for UI Kit's button, switch,
   segmented, slider, dial, trackball, dialog and glass card.
3. The App card shows the Voice Assistant settings on a tab named Voice (`componentLibrary.label`); `src/settings.ts`
   is their one declaration and `app.json` is generated from it (`gen-app-json.mts`).

## How a sentence runs

`parser` reads the model's function call text, `context` describes the visible controls compactly, `vocabulary` builds
one function per control, `validator` accepts a call only for a visible, enabled control and a value inside its range,
and `executor` runs the same handler a click calls. One sentence is one undo step; a button press cannot be taken back.
`fixed-phrases` reads common commands in English, Russian, Ukrainian, Polish and German before the model is asked, from
the labels and aliases the app declared; a sentence it does not fully understand goes to the model, and a value several
controls offer is left to the validator to ask about. A refusal says why, such as a control's limit. A control may declare a
`window` and one `dismiss` control in it: while the window is shown only its controls are driven, and a no or cancel word
presses the dismiss control. A `guarded` control or action runs only when its own words are said, never on a model guess. The model (FunctionGemma 270M, half-precision weights, 570 MB) runs
in a Web Worker so the page keeps drawing. Its runtime (transformers.js and ONNX Runtime Web) is checked against the
SHA-256 digests in `src/model/runtime.ts`; no npm package carries it. Managed runs use XR Build's verified workspace store,
while published pages fetch it from the public host.

## Speech

`src/speech` captures the microphone at 16 kHz (an AudioWorklet), recognises it with TinyASR and finds the language with
TinyLID, each in its own Web Worker. Managed runs use the verified workspace files; offline packages carry their selected
files, and published pages fetch from the public hosts. Each file is checked against a pinned SHA-256; the models are never committed. Only a finished sentence
reaches the assistant. Settings: Voice, Microphone (System default, or one of the microphones of the computer showing Settings, chosen by name and applied without a restart; one that is not connected falls back to the system default and the status line says so; the name is never logged or packaged), Listening (Continuous starts with the app; Push to talk listens while the microphone
button, the V key or the `push-to-talk` controller action is held), Captions, Action feedback, Languages, Spoken language and
Speech accuracy. On automatic each sentence is recognised in the likeliest of the chosen languages, and stays in the
language of the sentences before it unless the whole sentence is clearly another; a fixed Spoken language recognises every
sentence in it. Speech is refused only when it is clearly in none of the chosen languages, with "not understood" in
the person's language and no language named. A sentence ends after 1.6 s
without new words or speech (sooner in English, Russian and Ukrainian, whose pack hears the end of a turn), so commands
can follow each other closely. With a text control focused, sentences fill it unless the whole sentence is a command (`src/dictation.ts`):
done, next (the next field, then the step's submit button), back, undo, delete the last word or sentence, clear, or another
control with its value; "write" before a command word writes it. Debug topics: Voice and
Voice timing (words only with Keep transcripts in logs on). `npx tsx test/speech/measure.mjs` prints word error and latency
per language on the recorded clips in `test/speech/clips`, which `test/speech/generate.mjs` renders with neural voices.

## Test app and developer view

`src/test-app` is the Gift Workshop, made only from UI Kit's controls: a step bar over six steps (Gift, Customize, Card,
Delivery, Review, Done) with Back and Continue on each, a live gift, card and shipping label drawn in code, a simulated
order and a headset Keyboard under the voice pill. It scales to the part of the panel the window shows
(`runtime.visibleDisplay()`), so no step is cut off or overlaps in a window of any shape. Every control and step is
declared to Voice Assistant with names in five languages; each works by press or poke too. Start the app with
`?voice-developer` on a loopback address, or turn Developer view on in Settings, to get typed input, a log, the commands
model's status as it changes (loading with its percentage, ready or failed), the declared controls and **Replay**, which runs 150 phrases (30 intents in English, Russian, Ukrainian, Polish and German) and
shows accuracy per language and command kind against 90% for English and 80% for the others. A second button replays 60
phrases (12 further intents) that were written after tuning and never used for it, so the two results stay apart.

## Tests

`pnpm test` in this project runs the parser, context, validator, assistant, settings, speech input (recorded speech through the
real recogniser) and the typed-commands browser-level test. The typed-commands test needs `XRB_CORE` to point at the core checkout.
The layout test draws both states in Chrome at three window shapes and checks that nothing is cut off or overlaps; it also needs
`XRB_PLUGIN_API` and `XRB_TEST_BROWSER`, and is skipped without a browser. The boot test starts the app through `src/main.tsx`
in Chrome, as a window does, and fails if start-up throws or the test app is not drawn; it needs the same two variables.
