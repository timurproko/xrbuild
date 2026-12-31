# Proposal

## Why

A switch lit and toggled from anywhere on its row: hovering or clicking the empty space beside it, its On or Off word or its setting's name in the App card, a library's settings or a plugin's settings changed the setting. Runtime's Fullscreen and Camera lit from their mode word and showed their tooltip over the empty row.

## What Changes

- Every switch takes the hover border, the pointer cursor and a click only on its track. The words beside it, its setting's name and the rest of its row do nothing.
- A boolean setting's field no longer wraps its switch in a label; the switch keeps its name from the field through `aria-label`.
- Runtime's Fullscreen and Camera, the Debug overlay and Close button and the cursor's Dot lose the row-wide wrapper that carried their tooltip, so the tooltip shows on the switch alone. Their layout stays where it was.
- The Design library's Switch page says that only the track answers.

## Capabilities

### Modified Capabilities

- `control-panel`: The Debug Overlay rule that a switch answers only its pill now holds for every switch.

## Impact

The design system's `Switch`, `FormField` and `PropertyField` and their styles, the Runtime, Debug and Mouse settings sections, the Settings card sample in the Design library and the tests that read the switch markup.
