# Proposal

## Why

A Meta Quest 2 has no physical keyboard, so a focused text field cannot be typed into in a headset. The approved plan for Voice Assistant's second round builds an on-screen keyboard for it.

## What Changes

- UI Kit: a Keyboard control tilted like a tray, drawn from the kit's own tray, key and label parts, with its React wrapper and a showcase entry. In a headset it shows while a text field has the focus; on a desktop it never does. A hand poke or a controller ray presses a key and types into the focused field; Done leaves the field.

## Capabilities

### Modified Capabilities

- `ui-kit-themes`: the on-screen keyboard.

## Impact

`packages/runtime/src/ui`, the UI Kit showcase and its tests.
