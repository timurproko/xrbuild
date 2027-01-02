# Design

## Context

The approved preview draws the keyboard from the UI Kit's own parts under the voice pill. The keyboard is a `Control`, so it takes the theme, events and poke targets every other control has.

## Decisions

- No new visual role: the tray is the `board` role and each key the `buttonPill` role, so all four themes draw it. `segmentCap` keys were invisible on Glass.
- It types into the field that has the focus (`focusedTextField()`), using the field's own `insert`, `backspace` and `blur`, so the field's `change` and `close` events carry the press source (`hand`, `controller`).
- It shows only when a field has the focus and the host says a headset session is running (`presenting`); `showWhen="field"` lets the showcase show it on a desktop. Its keys take no input while it is hidden.
- The keyboard is a separate control from the pill, so an app places it under its pill.
