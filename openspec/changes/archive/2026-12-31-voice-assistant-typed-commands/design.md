# Design

## Context

Voice Assistant is the first piece of a larger plan (microphone, speech recognition, language detection come later). This piece proves the part after speech: a sentence becomes calls on registered controls, each call is checked, and a passing call runs the same handler a click runs.

## Decisions

- **Library app, opt-in.** An app takes Voice Assistant through a package dependency and a `componentLibraries` entry; code, model runtime and worker are reachable only from that import, so other apps' bundles hold none of it.
- **One function per control.** The model sees functions named from control ids (`choose_gift_wrap`, `switch_gift_card`) plus one per custom action and `undo`. A generic `set_value`/`change_value` form stays valid so a model that names controls itself still works. Calls are expanded to the generic form before validation.
- **Validation is deterministic.** A call runs only for a visible, enabled control, with an option that exists or a value inside its range. Unsure results follow the app's When unsure setting.
- **Undo per sentence.** One sentence is one undo step; a button press cannot be taken back and is reported as such.
- **Weights.** The 4-bit weight files decode to unusable calls with this model; every device runs the half-precision weights.
- **Rules first, model second.** Common commands are read one clause at a time by rules that return calls in the model's own call format, so the same validator, executor and undo apply. If any clause is not understood the whole sentence goes to the model; the rules never guess, and a value several controls offer is left to the validator to ask about. Control, option and action names come from the app's labels and aliases.
- **Runtime checked at load.** The model runtime is fetched when the model loads and refused unless its SHA-256 matches the release the app was tested with.
- **Parameter kinds.** Toggle, several-of and heading are plain strings in the existing settings store; `lock: 'next-start'` is enforced in the panel and refused by the settings route while the app runs.

## Risks

Measured accuracy of the model on the 120-phrase replay is below the plan's bar; the replay is the instrument for the follow-up choices.
