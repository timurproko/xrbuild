# Design

## Context

The preview approved on the plan draws the field from the UI Kit's own parts. The field is a `Control`, so it takes the theme, enabled state, events and poke targets every other control has.

## Decisions

- The well uses the existing `segmentWell` visual role, so all four themes draw it without a new role.
- Focus, leave and typing use the kit's existing events: `open` (focus), `close` (leave), `change` `{ value, source }` and `action` `{ type: 'next' | 'end' }` for Tab and Enter.
- The keyboard is a `keydown` listener held only while the field is focused. Keys typed into a page input are left alone. Only one field is focused at a time; Tab or Enter moves to the next enabled, visible field in the order the fields were made.
- Voice `open` and `close` apply to dialog and text controls. While a field has focus every sentence is text except the fixed field phrases, which are read first and only when the words are nothing but the verb and the field's name (so "clear skies" is text).
- `submit` on a button and `required` on a field give the check for Continue: the press is refused, names what is missing and marks each field with a red hint.
