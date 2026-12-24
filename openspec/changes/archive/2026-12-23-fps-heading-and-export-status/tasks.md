# Tasks

## 1. Plugin boolean settings as switches

- [x] 1.1 `SettingControl` draws a boolean setting as `Field` with `Switch`, keeping its name, value, disabled state and form link.

## 2. One column per plugin boolean setting

- [x] 2.1 Drop the rule that stretched a boolean setting across the settings grid, and re-pin `style.css` in `src/prerequisite-resources.ts`.

## 3. FPS heading

- [x] 3.1 Render's Adaptive FPS section is headed FPS; the tests, README, `docs/debug.md`, `docs/embedded-extensions.md` and `ui/design-system/DESIGN-SYSTEM.md` name it so.

## 4. Exporting title

- [x] 4.1 A running source export's progress dialog is titled Exporting.

## 5. Exporting in the status bar

- [x] 5.1 The status bar shows `Exporting...` with a spinner while a source export is queued or running, outranking a Rebuild queued behind a running export.
- [x] 5.2 A browser test starts Export ZIP…, closes its dialog and reads `Exporting...` in the bar until the export ends.
