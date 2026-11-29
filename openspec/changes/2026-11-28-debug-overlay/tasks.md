# Tasks

## 1. Host shortcut

- [x] 1.1 Parse `debug.shortcut` from the host config and match it in window key handling beside Escape, swallowing the combination; cover matching, modifiers and the absent-config case in host tests.
- [x] 1.2 Send the overlay toggle to the page on the host channel and add it to the SDK protocol; cover with protocol tests.

## 2. SDK overlay

- [ ] 2.1 Lazy-load the card library on first toggle and mount the preset's cards in a docked container that ignores pointer and hand input; test that nothing loads before the first toggle.
- [ ] 2.2 Watch the preset's topics only while visible; test watch and unwatch on show and hide.
- [ ] 2.3 Mount the sheet once per eye in 3D with one shared subscription and rebuild on a 2D/3D switch; test placement maths for both views.

## 3. Overlay options per preset

- [ ] 3.1 Add `overlay` position, opacity and size to presets with defaults on read; test older preset files.
- [ ] 3.2 Add the Overlay tab to the Debug page side panel with position, opacity, size and the current shortcut.

## 4. Shortcut setting

- [ ] 4.1 Add the `shortcut` panel setting type with key capture and validation; test accepted and rejected combinations.
- [ ] 4.2 Declare the shortcut in the debug plugin and pass the resolved `debug` configuration to runs.

## 5. Packages

- [ ] 5.1 Add the card library and the resolved preset to packager snapshots and `xrb-app.json`, omitted for None; test package content for both cases.
- [ ] 5.2 Document the overlay, the shortcut and packaging behaviour in the Debug guide.
