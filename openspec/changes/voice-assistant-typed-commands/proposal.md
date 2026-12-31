# Proposal

## Why

People should be able to operate an app by typing or saying what they want, with every command checked against the controls the app really shows before it runs. The first piece builds the part that needs no microphone: typed commands turned into checked actions, on the same path as a click, so accuracy can be measured before speech is added.

## What Changes

- Add Voice Assistant as a library app beside UI Kit. Apps opt in through a package dependency and a `componentLibraries` entry; apps that do not declare it load none of it.
- Provide a registration API and React hook for controls and custom actions, a compact context, an action vocabulary, a deterministic validator, an executor that uses the same handlers as a click, and undo.
- Run FunctionGemma 270M in a Web Worker; add a developer view with typed input, a log and a replay of 120 phrases in five languages scored per language and command kind.
- Add a two-state test app made only of UI Kit's existing controls, with adapters that register them.
- Add library parameter kinds: toggle, several-of and heading, and a `next-start` lock that the panel disables while the app runs and the server refuses to change.
- Add the piece 1 settings to the App card's Voice Assistant section.
- Understand common commands in the five languages by rules before the model is asked, using the names an app declares; a sentence the rules do not fully understand goes to the model unchanged. The model alone understood too few phrases.
- Fetch the model runtime when the model loads and check each file against pinned SHA-256 digests, instead of installing npm packages whose file paths exceed what a Windows workspace holds.

## Capabilities

### New Capabilities

- `voice-assistant`: typed commands, checked actions, undo, opt-in loading and the developer view.

### Modified Capabilities

- `app-library-parameters`: toggle, several-of and heading parameters and next-start locks.

## Impact

- `@app/runtime` component-settings contract and its SDK re-export; control panel App card and settings route.
- New embedded project `voice-assistant`; nothing changes in UI Kit's components, the native host, plugins or Launcher.
