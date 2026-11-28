# Tasks

## 1. Debug topics on the host channel

- [x] 1.1 Add the `debug` and `debug-control` message types to the host channel and the SDK protocol with declare, data, watch and page-publish operations; cover encoding, size caps and namespace rejection in protocol tests.
- [x] 1.2 Retain the newest declaration and value per topic, replay declarations to late clients and forward data only to watching clients; cover with host channel tests.
- [x] 1.3 Tell publishers whether a topic is watched and stop sampling when it is not; cover the no-watcher case in host and SDK tests.

## 2. Core topics from existing data

- [x] 2.1 Publish `core.frame` from the SDK with fps, frame time, average, 1% and 0.1% lows over 1024 frames, render time and hand latency; test the lows on fixed frame sequences.
- [x] 2.2 Publish `core.session` from the host's status values; test the mapping.
- [x] 2.3 Expose the input provider's image streams as `core.cameras` and switch streams with watch state; test on and off without restart.

## 3. Shared chart library, embedded debug plugin and cards

- [x] 3.0 Add `packages/charts` with dependency-free `graph`, `bars` and `meter` primitives (create, update, dispose), design-token colours with fallbacks, served by the panel at `/charts/`; test rendering, theme change, disposal and use without the panel stylesheet.
- [x] 3.1 Add `embedded/plugins/debug` with its manifest and the `debug-module` export, and resolve it in the panel like the calibration export; test absent, disabled and enabled plugin states.
- [x] 3.2 Build the card library on the shared chart primitives with one card contract (mount, update, dispose, read-only): generic `metrics`, `record` and `images` cards, the specialised frame card, unavailable and empty states, design-system styling in light and dark; test rendering from recorded topic messages.

## 4. Debug page

- [x] 4.1 Serve `/debug/`, add the menu entry and reserved prefix, and connect the page to run events and the running host's channel.
- [x] 4.2 Build the board with add, remove and drag reordering, and the library grouped by source with reasons for unavailable cards; test the ordering and library state logic.

## 5. Workspace presets

- [x] 5.1 Add the preset store with atomic writes, validation, built-in defaults and reset, served through the plugin's tools API; test corrupt files, interrupted writes and reset.
- [x] 5.2 Add the presets menu with select, add, rename, duplicate and delete, saving board edits into the active preset.

## 6. Per-app preset and app page card

- [ ] 6.1 Add `debugPreset` to personal run settings with default, preset and None, and the global default preset; test resolution and the deleted-preset fallback.
- [ ] 6.2 Replace the Analytics card and Cameras toggle on the app page with the Debug card for the resolved preset; keep the header rate chips.
- [ ] 6.3 Write the Debug guide and update the embedded extension contract with the `debug-module` export and topic contract.
