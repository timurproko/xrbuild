# Proposal

## Why

Voice Assistant's text kind only fills a field, and the UI Kit has no text field, so a form cannot be written by voice or keyboard. The approved plan for Voice Assistant's second round starts with a text field.

## What Changes

- UI Kit: a TextField control (one line or several, title above-left, placeholder, hint line, focus ring, blinking caret, clear button, grey words still being heard), its React wrapper and a showcase entry. On a desktop a focused field takes the computer's keyboard.
- Voice Assistant: the text kind gains open and close beside fill; a VoiceTextField adapter; fixed phrases in five languages for a field's name, done, next field, clear and replace; dictation appends each sentence while a field is focused; the status line shows Writing in the field; a Continue button reports the required fields that are empty.

## Capabilities

### Modified Capabilities

- `ui-kit-themes`: the text field.
- `voice-assistant`: text fields by voice.

## Impact

`packages/runtime/src/ui`, the UI Kit showcase and the Voice Assistant library and test app.
