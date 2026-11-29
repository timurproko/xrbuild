# Debug

The **Debug** page (`/debug/`, in the menu after Hands) shows live diagnostic cards on a board you arrange once
and save as a **preset**. Each app picks a preset, and the app page shows that preset's cards live while the app
runs, in the Debug card that replaced Analytics.

Debug comes from the embedded **Debug** plugin. With the plugin disabled in **Plugins**, the menu entry, the page
and the app page card are gone. Opening the page starts nothing and writes nothing.

## The board

- **Library** (right): every card that can be shown, grouped by source (Performance, Input, the running app). Tick
  a card to add it at the end of the board; untick it to remove it. A card that has no live data says why: no app
  is running, the running app does not publish it, or its input sends no camera images.
- **Board** (left): the active preset's cards. Drag a card onto another to give it that position; **×** removes
  it. Every edit saves at once into the active preset.
- With no app running the board keeps its cards with empty values and stays editable. When an app starts, the
  cards fill in without reloading the page.

## Cards

| Card | Source | Shows |
| --- | --- | --- |
| Frame | the app page (SDK) | fps, frame time, average fps and the 1% and 0.1% lows over the last 1024 frames, render time, hand latency, frame-time bars |
| Session | the host | uptime, channel clients, hand state, tracking rate, hand count, size per eye, latency |
| Cameras | the input provider | its camera images with detections; "No stream" until a stream sends an image |
| Synthetic samples | the optional synthetic Hand provider | generated sample rate and scenario step; requires explicitly selecting this provider |

Values are coloured by the thresholds their source declares (green, amber, red). The lows are the average fps of
the slowest 1% and 0.1% of the last 1024 frames (at least one frame each). The Cameras card turns the input's
image streams on while it is shown and off when no card shows it; the app does not restart. There is no separate
Cameras toggle any more.

Installed plugins may declare additional data-only cards, listed under their plugin title even before an app
runs. Their cards explain when a plugin is disabled, not selected for the running app, or has not published yet.
Apps can declare their own topics through [`xrb.debug`](../packages/sdk/README.md#app-debug-topics); those are
grouped under the running app's name. Presets keep unavailable topics rather than removing them.

Nothing is sampled or sent while no card shows a topic: an app with no visible Frame card does not measure frame
statistics.

## Presets

Presets live in the selected workspace, `config/plugins/debug/presets.json`, so every browser sees the same presets
and card order. The **Presets** menu selects, adds, renames, duplicates and deletes presets, sets the global
default, and **Reset to defaults** restores the built-ins (Performance, Cameras, Everything) while keeping your
own presets. Saves are atomic: an interrupted save leaves the previous file readable. A file that cannot be read
shows the built-ins with a notice; the next save keeps a copy as `presets.corrupt.json` and replaces it. Two
browsers editing at once never overwrite each other: the later save reloads the current presets instead.

## Per-app preset

The app page's run controls have a **Debug** choice: **Default** (the global default preset), any preset, or
**None**. None hides the app page's Debug card and nothing watches debug topics for that app. If the chosen
preset is deleted, the app uses the global default and the choice says so. The choice is a personal run choice,
kept with the other run toggles and sent with Run (`debugPreset`).

## For developers

- Publishers send data only: a topic declaration (title, group, kind `metrics`, `record` or `images`, fields with
  label, unit and optional thresholds) and values. The Debug module alone decides how a kind is drawn; charts come
  from the shared chart library ([`packages/charts`](../packages/charts/README.md)), which any module can use.
- The wire contract (host channel types 9 and 106, namespaces, caps, watch state) and the plugin's `debug-module`
  export are described in [Embedded and user extension contracts](embedded-extensions.md#debug-module-and-topics).
- Tests: `node --test test/debug-module.test.ts` in `packages/control-panel`, `node --test "test/**/*.test.js"` in
  `packages/charts`, `node --test test/debug-topics.test.ts` in `packages/sdk`, and `host-tests.exe` for the host.
- Native publisher checks (including ABI 1.0 compatibility, size/rate caps and the real synthetic-DLL-to-card
  path) have a CEF-free build in `native/plugin-sdk/tests`; see the extension contract's
  [native publishing section](embedded-extensions.md#native-plugin-publishers-abi-11).
- After a host channel or SDK change, rebuild the host and the apps: an app built with an older SDK publishes no
  Frame topic, and its card says so.
