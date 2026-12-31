# Proposal

## Why

The commands model alone understood about a fifth of the replay phrases and a tenth of phrases it had not seen, far below the 90% (English) and 80% (other languages) bar, and each sentence took about a second. Common commands can be read exactly and instantly by rules, so the model is only needed for what the rules do not understand.

## What Changes

- Voice Assistant understands common commands in English, Russian, Ukrainian, Polish and German by rules before it asks the commands model. A sentence the rules do not fully understand goes to the model unchanged.
- An app teaches the rules by naming its controls, options and actions through the aliases it already declares.
- The model runtime (transformers.js and ONNX Runtime Web) is fetched and checked against pinned SHA-256 digests when the model loads, instead of being installed as npm packages whose file paths exceed what a Windows workspace can hold.
- The developer view shows which sentences the rules understood and can replay with the rules off.

## Capabilities

### Modified Capabilities

- `voice-assistant`: fixed phrases before the model, and a checked model runtime.

## Impact

- `embedded/projects/core/voice-assistant` only; two npm dependencies are removed from its package.
