# Voice Assistant

A library app that turns a typed sentence into checked actions on the controls an app really shows. This first piece takes
typed commands only; the microphone, speech recognition and language detection come later.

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
controls offer is left to the validator to ask about. The model (FunctionGemma 270M, half-precision weights, 570 MB) runs
in a Web Worker so the page keeps drawing. Its runtime (transformers.js and ONNX Runtime Web) is fetched when the model
loads and checked against the SHA-256 digests in `src/model/runtime.ts`; no npm package carries it.

## Test app and developer view

`src/test-app` is a two-state app (Design and Review) made only from UI Kit's existing controls, set in a grid that
shrinks to the part of the panel the window shows (`runtime.visibleDisplay()`), so neither state is cut off or
overlaps in a window of any shape. Its controls hide their status lines; the summary states every value. Start the app with
`?voice-developer` on a loopback address, or turn Developer view on in Settings, to get typed input, a log, the declared
controls and **Replay**, which runs 120 phrases (24 intents in English, Russian, Ukrainian, Polish and German) and
shows accuracy per language and command kind against 90% for English and 80% for the others. A second button replays 60
phrases (12 further intents) that were written after tuning and never used for it, so the two results stay apart.

## Tests

`pnpm test` in this project runs the parser, context, validator, assistant, settings and the typed-commands browser-level
test. The typed-commands test needs `XRB_CORE` to point at the core checkout. The layout test draws both states in
Chrome at three window shapes and checks that nothing is cut off or overlaps; it also needs `XRB_PLUGIN_API` and
`XRB_TEST_BROWSER`, and is skipped without a browser.
