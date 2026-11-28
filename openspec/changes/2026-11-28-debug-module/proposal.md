# Proposal

## Why

Live diagnostics are scattered: the app page has a fixed Analytics card and a Cameras toggle, Hands has its own rate chips, and nothing shows frame-time lows, machine load or renderer cost. There is no way to choose what to watch per app, and no common way for core or a plugin to offer a new value. A Debug module with one data contract and one card library gives a single place to compose, save and reuse diagnostic views.

## What Changes

- Add a core-owned embedded `debug` plugin and a **Debug** entry in the primary menu at `/debug/`. The core page owns the shell, route and menu entry; the plugin owns the card library, the board and the preset store, mounted the way the calibration module is.
- Add **debug topics**: a publisher declares a topic (title, group, kind, fields) and sends values for it. Publishers send data only; the Debug module alone decides how each kind is drawn. Kinds in this change: `metrics`, `record`, `images`.
- Add a shared core chart library (`packages/charts`): graph, bars and meter primitives that any panel module or app overlay can use. The Debug module does not own chart drawing; it composes cards from these primitives, and another module such as Hands can draw the same chart on its own page from the same data.
- Carry topics on the host channel, retained per topic, and send them only while a client watches.
- Publish the first core topics from data that already exists: frame (fps, frame time, lows, render time, hand latency), session (what the Analytics card showed) and the input provider's camera streams.
- Add the Debug page: a board of cards with drag reordering and removal, a library of available cards grouped by source, and a presets menu (select, add, rename, duplicate, delete, reset to defaults).
- Store presets in the selected workspace, with built-in Performance, Cameras and Everything defaults.
- Add a per-app **Debug preset** run setting, including **None**, and a global default preset.
- Replace the Analytics card on the app page with a Debug card that shows the app's preset live; remove the separate Cameras toggle.

Not in this change: the in-app overlay and shortcut, machine/system/renderer topics, publishing from native plugins, tracking cards, audio.

## Capabilities

### New Capabilities

- `debug-module`: Debug topics, the card library, the Debug page, workspace presets and per-app preset selection.
- `charts`: Shared chart primitives used by the Debug cards and available to other modules.

### Modified Capabilities

None. The Analytics card and Cameras toggle are not covered by an existing requirement.

## Impact

- `packages/charts/` (new): dependency-free chart primitives, served by the panel.
- `embedded/plugins/debug/` (new): manifest, panel tools module, browser card library and board.
- `packages/control-panel`: `/debug/` route and page shell, menu entry and reserved prefix, debug tools loader, run settings field, app page card.
- `native/host`: debug message types on the host channel with per-topic retention and watch state.
- `packages/sdk`: frame topic publisher and channel support for debug messages.
- Docs: a Debug guide and the embedded extension contract.
