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
Speech accuracy. With a text control focused, sentences fill it unless the whole sentence is a command (`src/dictation.ts`):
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

## Voice run

`pnpm voice-run` says every case to the real Gift Workshop scene with synthesized voices, then types it, and saves what
happened, so a fault in hearing is told apart from one in understanding without anyone speaking. The cases come from the
controls the app declares on each step, said in the wordings of `test/voice-run/phrasing/en.mjs`: each option, number
(inside and outside its range, biggest and smallest), switch and button, fields opened, filled, dictated into and left,
commands said into a field, steps by name and number (and steps not open yet), the order question, sentences that must do
nothing, several commands in a row, free speech that fills a whole form and a whole order by voice. A new control is covered
by the next run. What a case must do is what the same request does by click; the run compares the screen after both.

Sound enters where the microphone does (100 ms chunks into the speech controller), so the run covers sentence ends, language
detection, the transcript, the command and the change on the controls. Piper renders the sentences on this computer
(`test/voice-run/voices.mjs` pins its Windows release and three voices under public-domain or CC0 licences); each is kept in
the ignored `.audio` folder, so a run hears the sound the run before it heard. Each case takes one voice, speed and noise level
picked from its id (`--variants all` says it in each). Synthesized voices are clearer than people: a good score is not proof
that the app hears a person as well.

- `--only <pattern>`, `--case <id>`, `--failed` (the run before's failures) or `--quick` pick the cases; `--mode speech|typed`,
  `--set tuning|held-out` and `--list` narrow it.
- `--settings '<json>'` or a file changes Voice Assistant's settings, `--model <module>` puts in a commands model (the module
  exports `createModel(settings)`; without one only the fixed phrases understand sentences) and `--rules off` turns the fixed
  phrases off, all without editing code.
- Each run writes `results.jsonl` (per case: what was said, the audio, the heard words and language, the actions chosen, the
  expected and actual screen, times and the failed stage), `summary.md` and `summary.json` to `test/voice-run/.runs/`, and
  compares with the run before (or `--against <folder>`): better, worse, unchanged.
- `phrasing/en.held-out.mjs` is a second set of wordings that tuning must never read; it is scored on its own line.
- A language is added as data: its voices in `voices.mjs` and its `phrasing/<language>.mjs` and `.held-out.mjs`.

`test/voice-run.test.mjs` runs the quick set (`test/voice-run/quick.mjs`) from clips committed in `test/voice-run/clips`, so a
pull request needs no synthesizer; a case that passed must keep passing. `pnpm voice-run --render-quick` renders those clips
again after a wording changes. The run needs `XRB_CORE` only when this project is outside the core checkout.
