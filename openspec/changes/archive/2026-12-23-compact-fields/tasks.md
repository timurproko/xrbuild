# Tasks

## 1. Compact-field layout

- [x] 1.1 Add `.xrb-compact-fields` and its `--xrb-compact-field-min` and `--xrb-compact-field-sides-min` tokens to `design-system.css`, replacing the `.xrb-field-switches` row and the `.governor-steppers` grid.
- [x] 1.2 Add the `CompactFields` and `packFields` primitives to `ui/react/design-system/`.

## 2. Use it on every card

- [x] 2.1 Runtime General packs its switches (Fullscreen and Camera share Display's column); the `groupSwitches` flag goes.
- [x] 2.2 Debug puts Overlay and Close button in the column beside Presets.
- [x] 2.3 Render packs its switches; Adaptive FPS steppers use `CompactFields`.
- [x] 2.4 The App card's own sections pack their switches and number steppers.

## 3. Gallery, documents and pins

- [x] 3.1 Show compact fields in the React blocks Controls case and add Camera to the Runtime sample.
- [x] 3.2 Describe compact fields in `ui/design-system/DESIGN-SYSTEM.md` and `README.md`.
- [x] 3.3 Re-pin `design-system.css` and `style.css` in `src/prerequisite-resources.ts`.

## 4. Tests

- [x] 4.1 `compact-fields.test.ts` checks which fields share a column; `compact-fields-browser.test.ts` checks Debug, Render and App Sound on the page and the wrap in a narrow column.
- [x] 4.2 `browser-run-presets-browser.test.ts` checks that Fullscreen and Camera share Display's column and wrap when narrow.
