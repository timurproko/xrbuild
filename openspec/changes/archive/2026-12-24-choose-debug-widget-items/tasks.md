## 1. Widgets choose which items their cards show, saved per preset

- [x] 1.1 Store an optional per-topic `hidden` map on presets and the custom values; validate it and keep it through fork, save, add, duplicate and app resolution.
- [x] 1.2 List each widget's items (`widgetItems`) and leave hidden items out of the FPS, Machine, Session and generic cards, with `setHide` redrawing a mounted card.
- [x] 1.3 Add the gear to each Widgets row and the shared-component dialog that ticks items, saving each change as a board edit.
- [x] 1.4 Carry the choices to apps as each card's `hide` through layout resolution, the console Debug tab and the runtime's widget check.

## 2. The Widgets list stays as it is while an app runs

- [x] 2.1 Build the list from plugins and the preset's cards only, and disable its rows without grips while an app runs.

## 3. Two board cards fit side by side at laptop widths

- [x] 3.1 Lower the shared grid's minimum track to 260 px and its fallback to 536 px.

## 4. Documentation

- [x] 4.1 Describe item choices, the running list and the grid in `docs/debug.md` and the SDK README.
