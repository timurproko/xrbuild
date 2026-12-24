# Tasks

## 1. Advanced runtime settings

- [x] 1.1 The plugin manifest accepts a boolean `advanced` on runtime `settings` fields as on `config` fields, and still refuses it on panel settings.
- [x] 1.2 `SettingsForm` draws advanced runtime settings last, in a collapsed Advanced disclosure with a divider, inside the runtime form.
- [x] 1.3 The disclosure spans the settings grid with its fields in two columns; `style.css` is re-pinned in `src/prerequisite-resources.ts`.
- [x] 1.4 Tests cover the manifest flag, the closed last section and, in a browser, its layout and the save of a folded field; `PLUGIN-MANAGER.md` documents the flag.
