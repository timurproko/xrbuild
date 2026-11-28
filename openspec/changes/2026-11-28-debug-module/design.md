# Design

## Context

Today the host prints one status line a second to the panel, the page reports fps and frame time to the host every 500 ms, and an input provider can publish camera images that the panel draws on the app page. The panel is framework-free ES modules with a shared design system. The primary menu and fixed pages are hard-coded; the calibration page shows the established way for a core page to mount a module that an embedded plugin exports. Hands presets live in browser storage. There is no keyboard-shortcut handling and no generic stats path.

The approved UX is a board of cards that the person arranges once and that later also appears as an in-app overlay. This change delivers the page, the data contract and the cards whose data already exists.

## Goals / Non-Goals

**Goals:** one data contract for every publisher; cards owned only by the Debug module and charts by a shared core library; presets that an app can read at launch; no cost when nobody watches.

**Non-Goals:** the overlay and shortcut; new measurements (machine, system, renderer); native plugin publishing; card types beyond the three kinds; history storage or export.

## Decisions

### 1. Publishers send data, the Debug module draws

A publisher never names a widget, a layout or code. It declares a topic and sends values:

```json
{ "op": "declare", "topic": "core.frame", "title": "Frame", "group": "Performance", "kind": "metrics",
  "fields": [{ "key": "fps", "label": "fps", "unit": "fps", "good": 57, "warn": 30 },
             { "key": "frameMs", "label": "frame", "unit": "ms" }] }
{ "op": "data", "topic": "core.frame", "t": 123456.7, "values": { "fps": 54, "frameMs": 18.6 } }
```

Kinds: `metrics` (numbers with unit, optional thresholds and maximum; drawn as value plus history), `record` (label/value rows) and `images` (the existing debug image streams). The card library maps a kind to a generic card, and may register a specialised card for a known core topic, such as the frame card with average, 1% and 0.1% lows. An unknown kind or malformed message is ignored and logged once.

Rejected: plugin-supplied widget modules or manifest-declared widget layouts. They were considered and dropped at review so plugins stay free of visualisation concerns.

### 2. Transport on the host channel

Two message types are added: host to client `debug` (declare and data, JSON payload after the standard header) and client to host `debug-control` (watch list, and publish from the page). The channel's newest-per-type retention is extended to newest-per-topic for debug messages, with declarations replayed to late clients. The host forwards data for a topic only to clients watching it and tells publishers whether a topic has watchers; an unwatched topic is neither sampled nor sent. Topic names are namespaced `core.*`, `app.*` and later `plugin.<id>.*`; the host rejects a publisher using another namespace.

### 3. First topics

- `core.frame` (SDK): fps, frame time, average and 1% / 0.1% lows over the last 1024 frames, render time, hand capture-to-page latency; sent four times a second.
- `core.session` (host): the values of the current status line (uptime, clients, hand state, tracking rate, hand count, eye size, latency). This keeps what the Analytics card showed.
- `core.cameras` (host): the input provider's image streams. Watching it turns the streams on through the existing camera control; no watcher turns them off.

### 4. Module split

The core panel serves `/debug/`, adds the menu entry between Hands and registered tools, and reserves the prefix. It resolves the enabled plugin that exports `debug-module`, as it resolves `camera-calibration`. The plugin's tools module serves the preset API and its browser modules: the card library (ES modules using DOM, design-system classes and the shared chart library, with no other dependency) and the board. With the plugin absent or disabled the menu entry and the app page card are hidden.

The card library is a separate module from the board so the later overlay can load it without the page.

### 4a. Charts are a shared core library, not part of Debug

Chart drawing lives in a new core package, `packages/charts`: dependency-free ES modules (DOM and canvas) exporting `graph` (line history), `bars` (per-sample bars with threshold colours) and `meter` (value against a total). Each primitive is created on an element, takes data through `update(values)` and releases everything in `dispose()`. Colours and type come from the design-system custom properties with built-in fallbacks, so a primitive also renders inside an app page that does not load the panel's stylesheet. The panel serves the package at `/charts/`.

The Debug module's responsibility is narrower: topics to cards, the board, presets, and showing them. A card arranges labels and values and delegates every chart to the shared library. Another module can use the same primitives on its own page and publish the same data as a topic; Debug then shows an identical chart with no code from that module. Further primitives (for example a timeline or a histogram) are added to the shared library with their first user.

Every card, generic or specialised, follows one small contract: `mount(element, declaration)`, `update(values)`, `dispose()`, read-only. Keeping Debug's own specialised cards on this contract leaves room for a module to contribute a card later without changing topics or presets; that extension is not part of this change.

Rejected: chart code inside the debug plugin. A module wanting the same chart would then either depend on the debug plugin or draw it a second time.

### 5. Presets in the workspace

`config/plugins/debug/presets.json` holds `{ version, defaultPreset, presets: [{ id, name, cards: [topic...] }] }`, written atomically through `GET`/`PUT /api/debug/presets`. A board edit saves into the active preset immediately. Built-in defaults: Performance (frame, session), Cameras (frame, cameras), Everything. Reset restores the built-ins and keeps user presets. A preset may list a topic nobody currently publishes; the card stays in place with an unavailable state.

### 6. Per-app preset

The app's personal run settings gain `debugPreset`: absent means the global default, a preset id selects it, `none` disables debug for the app. The app page's Analytics card is replaced by a Debug card that mounts the card library with the app's resolved preset while the app runs and links to `/debug/`. The header rate chips stay.

### 7. No app running

The page keeps the board and library usable with empty values. It follows the panel's run events and connects to the running host's channel, as the app page does today.

## Risks / Trade-offs

- Per-topic retention changes a core channel rule: bounded by a topic cap (64) and payload cap (16 KB) per message, excess rejected and logged.
- Replacing the Analytics card makes this change larger: accepted at review for a single source of truth.
- The frame card's lows depend on the page sampling every frame: sampling is a ring buffer of numbers and runs only while watched.

## Migration Plan

No stored data changes. `run.json` without `debugPreset` uses the default. The Cameras toggle state in existing run settings is ignored after this change.
