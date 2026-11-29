# Debug

The **Debug** page (`/debug/`, in the menu after Hands) shows live diagnostic cards on a board you arrange once
and save as a **preset**. Each supported app keeps a **Debug** card across Develop, Publish, Build and Settings.
Its header's right-hand dropdown selects the preset without a tooltip. Cards use the same responsive grid,
spacing and preset order as the Debug page, with fewer columns in narrower space and equal card heights per row. They show live values while
that app runs and empty values while stopped, without repeated “No app is running” messages.

Debug comes from the embedded **Debug** plugin. When Debug is unavailable, the app page hides the entire Debug
block instead of showing an unavailable selector or rebuild/enable explanation. Disabled or absent plugins and
unsupported headset apps also hide it. Supported apps still keep it while stopped or set to None.
Debug's dependency-free module and browser assets load directly from the selected plugin's checked source,
independently of the shared application-component cache. Opening Debug and changing its browser UI need no app,
native or service rebuild. Server-side module changes may require a panel restart, not a rebuild. Other installed
components still enforce their own cache/readiness checks, so an unrelated Rebuild notice may remain.
Opening the Debug page starts nothing and writes nothing.

## The board

- **Library** tab (right sidebar): every card that can be shown, grouped by source (Performance, Input, the running app). Tick
  a card to add it at the end of the board; untick it to remove it. Disabled plugins and their empty groups are omitted; re-enabling restores their saved checkbox states. Plugin changes refresh the Library without changing presets.
  Widget cards show actionable reasons such as an unpublished topic or missing camera images while an app runs.
- **Board** (left): the active preset's cards. A six-dot grip at each card's top center indicates dragging. The full destination slot is highlighted with a filled placeholder, not a line or outline. The grid stays steady until drop, which moves the widget to that slot; cancelling changes nothing. Arrow keys on a focused grip move the card one position; **×** removes it using the standard shared icon and hover target. Every edit saves at once into the active preset.
- With no app running the board keeps its cards with empty values and stays editable. When an app starts, the
  cards fill in without reloading the page. The board repeats neither the Debug heading nor a running-status line; status lives in the header.

## Cards

Widget headers show only their titles, without repeated source-group subtitles such as Performance. Frame uses matching fps/ms-per-frame headline blocks with labels above one-decimal values; average and low FPS keep the same precision. Frame and Machine graphs share a bottom baseline, height and padding. Unconstrained constant sparklines are centered vertically, and Renderer rows share column widths so their graphs have equal lengths. The Debug
page's library still groups available cards by source. Open that page from the app menu to edit presets.

| Card | Source | Shows |
| --- | --- | --- |
| Frame | the app page (SDK) | fps, frame time, average fps and the 1% and 0.1% lows over the last 1024 frames, render time, hand latency, frame-time bars |
| Session | the host | uptime, channel clients, hand state, tracking rate, hand count, size per eye, latency |
| Machine | the host | CPU, GPU, RAM and VRAM as four full-width stacked meters with their totals, matching distinct colors in the bottom history graph |
| Renderer | the app page (SDK) | three.js draw calls and triangles per frame summed over both eyes, geometries, textures, shader programs, eye size |
| System | the host | screen and refresh rate, window, GPU, CPU and cores, memory, operating system, display provider and its current view (2D or 3D), input providers |
| Cameras | the input provider | its camera images with detections; "No stream" until a stream sends an image |
| Synthetic samples | the optional synthetic Hand provider | generated sample rate and scenario step; requires explicitly selecting this provider |

Values are coloured by the thresholds their source declares (green, amber, red). Machine uses distinct series colors for its bars and matching graph traces; CPU/GPU warning and error colors remain on their numeric values. Machine history normalizes values to percentages and fits the recorded range to the full graph height; meter fills retain their absolute percentage scale. The lows are the average fps of
the slowest 1% and 0.1% of the last 1024 frames (at least one frame each). The Cameras card turns the input's
image streams on while it is shown and off when no card shows it; the app does not restart. There is no separate
Cameras toggle any more.

Installed plugins may declare additional data-only cards, listed under their plugin title even before an app
runs, but disabled plugins are hidden from the Library. Already saved board cards remain and explain when their plugin is disabled, not selected for the running app, or has not published yet.
Apps can declare their own topics through [`runtime.debug`](../packages/sdk/README.md#app-debug-topics); those are
grouped under the running app's name. Presets keep unavailable topics rather than removing them.

Nothing is sampled or sent while no card shows a topic: an app with no visible Frame card does not measure frame
statistics.

Machine, Renderer and System tell a CPU limit from a GPU limit, a memory problem or an expensive scene:

- **Machine** figures are system-wide, as Task Manager shows them, not only this app. GPU load is the busiest engine
  of the adapter the host renders on, and video memory is that adapter's dedicated memory. CPU and GPU load need two
  samples, so they appear one second after the card is shown. A figure this machine cannot measure shows as
  *unavailable* (logged once in the app's log) while the others keep updating. Packaged apps measure it too.
- **Renderer** counts every eye pass, so a 3D frame of 100 draw calls per eye shows 200. The SDK reads the
  renderer's counters and never changes its settings: an app that turned off three.js automatic counter reset keeps
  its own counters, and the card shows the per-frame difference.
- **System** is sent once when the app starts and again when the view switches between 2D and 3D. Providers are shown
  by their provider names.
- Not measured: per-process figures, temperatures, history export, and machines other than Windows.

## Presets

Presets live in the selected workspace, `config/plugins/debug/presets.json`, so every browser sees the same presets
and card order. The **Presets** tab selects, adds, renames, duplicates and deletes presets, sets the global
default, and **Reset to defaults** restores the built-ins (Performance, Cameras, Everything) while keeping your
own presets. Saves are atomic: an interrupted save leaves the previous file readable. A file that cannot be read
shows the built-ins with a notice; the next save keeps a copy as `presets.corrupt.json` and replaces it. Two
browsers editing at once never overwrite each other: the later save reloads the current presets instead.

The right-hand sidebar has **Presets**, **Library** and **Overlay** tabs using the shared design-system tab bar.
It fits the active tab's content beside the framed widget area on desktop, with a viewport cap and internal scrolling for long content, and
stacks below it on narrow screens.
Drag its divider to resize it, use Left/Right arrows (Shift for larger steps), or double-click to reset. Debug and
Hands remember their widths independently in this browser. Idle library checkboxes show no repeated run-state messages.

The header's centered **Play/Stop** controls a dedicated background diagnostic app, not the selection on
**Apps**. Its tooltips are exactly Start and Stop. The host stays hidden, uses only the desktop renderer, and starts
no hand provider, camera or platform. A small animated three.js scene cycles real visible meshes, varying draw calls and triangles while reusing bounded geometry, texture and shader resources. Measurements are never fabricated; machine, session and system values come from the native host. Stop closes the hidden host through normal window shutdown rather than waiting for forced termination. No user project is created or changed. A normal app already
running must be stopped explicitly; Debug never replaces or stops it. Pending actions disable repeated clicks.
Opening Debug never launches anything. The explicit first Start may prepare an outdated native host only, through
the normal job dialog, without building apps or refreshing unrelated service caches.

The app header's switch, title and reusable compact profile dropdown share a vertical center with balanced top/bottom spacing; the popup aligns to its right edge. See [shared UI components](ui-components.md).

The shared Start/Stop buttons retain a visible background and border when idle, with distinct hover and keyboard-focus states.

Apps, Hands and Debug use lowercase header lifecycle badges such as **not started**, **starting**, **running**, **stopping** and **stopped**, always after restart, rebuild and update indicators. Debug shows **busy** if another app owns its host.

The built-in **Performance** preset shows Frame, Session, Machine, Renderer and System; **Everything** adds Cameras.
Presets already saved in the workspace keep their cards; the new cards are in the library, and **Reset to defaults**
applies the current built-ins.

## Per-app preset

The Debug card's compact header dropdown lists the same named profiles as the editor, marking the global default. It reserves the longest option's width so choosing a shorter profile does not move the switch, centers its text and constrains its popup to the viewport. Title-to-widget spacing is balanced with the bottom padding.
The switch on its left turns debugging off: no widgets are shown, the dropdown is disabled, and the card says
only **Debug is off.** Turning it back on restores that app's previous profile. Existing saved None choices
remain off until enabled, and launch/package behavior still uses `debugPreset: none` while off. Pointer toggles have no focus ring; keyboard toggles retain their focus indicator.
Empty profiles explain how to add cards on the Debug page. If the chosen preset is deleted,
the app uses the global default and the choice explains the fallback. The choice is saved per app in this browser
and sent with Run and Build package (`debugPreset`). Changing it updates the page immediately, including while
running, but does not change the frozen running overlay. Selecting another app shows that app's choice and never
subscribes to the other app's running host.

## In-app overlay

In a hosted app, press **Ctrl+D** to show or hide its debug preset. It starts hidden on every launch. The host
handles the shortcut even without Keyboard input and does not forward the matching key to the app. None removes
the shortcut and overlay. Browser-only previews do not have an overlay.

The Debug page's **Overlay** tab edits the selected preset's **Position** (top, bottom, left, right or fill),
**Background opacity** (0–1) and **Size** (small, medium or large). Old presets use top, 0.7 and medium. Cards keep
the board order; top and bottom share the available width, left and right form a column. Cards are read-only and
pointer/hand input passes through to the app. In 3D, identical sheets appear in both eye halves at screen depth;
switching to 2D leaves one sheet. Both eye mounts share a single topic connection.

**Settings → Debug → Overlay shortcut** records keys when the field is focused. Use Ctrl or Alt with a key
(including navigation or punctuation keys), or a function key alone (Shift is optional). Escape, bare letters and OS-key combinations
are rejected without replacing the previous value. Canonical values look like `Ctrl+KeyD` or `F12`. The Debug
page shows the current shortcut. Preset and shortcut edits apply on the next app start or package build.

## Packages

Build package freezes the app's selected preset, its overlay options and the current shortcut into `xrb-app.json`.
Hosted pipeline targets receive checked standalone `app/app-debug/cards.mjs`, `client.mjs`, `topic-sources.mjs`
and `charts/index.js` files; legacy publication staging retains `app/xrb-debug/` paths. The pipeline declares and hashes all four files and normalizes
only their generated config paths, without relaxing non-app leak checks or rewriting library source bytes;
no panel, workspace paths, preset editor or dependency installation is needed on the destination machine.
The overlay loads these libraries only on first show and watches topics only while visible. A package built
with None contains neither debug configuration nor those library files. WebXR packages contain no native overlay.
Existing packages remain unchanged until rebuilt.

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
