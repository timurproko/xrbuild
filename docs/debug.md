# Debug

Select **Tests** in the header to [run a PC or Quest check](pc-checks.md), select one part, or inspect its saved reports. **Overlay**, the first choice and the one Debug opens with, keeps the existing widgets, settings and background diagnostics.

The **Overlay** workspace (`/debug/`, in the menu after Hands) shows live diagnostic cards on a board you arrange once
and save as a **preset**. Each supported app keeps a **Debug** card across Develop, Publish, Build and Settings.
Its header's right-hand dropdown selects the preset without a tooltip. Cards use the same responsive grid,
spacing and preset order as the Debug page, with fewer columns in narrower space and equal card heights per row. Two cards sit side by side once each can be 260 px wide, so the Debug page shows two columns beside its sidebar at the sidebar's default width. They show live values while
that app runs and empty values while stopped, without repeated “No app is running” messages.

Debug comes from the embedded **Debug** plugin. When Debug is unavailable, the app page hides the entire Debug
block instead of showing an unavailable selector or rebuild/enable explanation. Disabled or absent plugins and
unsupported headset apps also hide it. Supported apps still keep it while stopped or set to None.
Debug's dependency-free module and browser assets load directly from the selected plugin's checked source,
independently of the shared application-component cache. Opening Debug and changing its browser UI need no app,
native or service rebuild. Server-side module changes may require a panel restart, not a rebuild. Other installed
components still enforce their own cache/readiness checks, so an unrelated Rebuild notice may remain.
Opening Debug does not launch a test or a device. Tests reconciles an interrupted journal when it first reads history.

## The board

- **Widgets** tab (right sidebar): available cards, with Performance first, Capture (Cameras) second, then other sources. Synthetic hand sample widgets are omitted without altering saved presets. Group headings use the shared section-heading typography and spacing, matching app Settings. Drag a palette item onto the board, or activate it with a pointer or keyboard, to add an independent widget instance. Add the same widget repeatedly, reorder or remove instances individually, and configure each Camera instance through the gear before its close button. Disabled plugins and their empty groups are omitted without changing saved instances. Plugin changes refresh Widgets without changing presets.
  Source reasons remain available in accessible card metadata, without yellow notices inside cards.
- Hovering or focusing a **Widgets** row shows a gear at its right. It opens a dialog with a checkbox for each item of that widget's card (see [Choosing a widget's items](#choosing-a-widgets-items)).
- While an app runs, **Widgets** keeps the groups and rows it shows while stopped, without explanation lines. Its rows keep their grip and still add widgets, and **Save preset** then shows them in the running app at once (see [Per-app presets](#per-app-presets)); the gears still work.
- **Board** (left): the active preset's cards. A six-dot grip at each card's top center indicates dragging. The full destination slot is highlighted with a filled placeholder, not a line or outline. The grid stays steady until drop, which moves the widget to that slot; cancelling changes nothing. Arrow keys on a focused grip move the card one position; **×** removes it using the standard shared icon and hover target. Every edit saves at once into the active preset. Each widget's bottom-right resize handle snaps between **One block** and **Two blocks**: drag right to widen to two grid blocks, drag left to return to one block, or focus it and press Enter/Space to toggle. Escape/pointer cancellation restores the starting width without saving. Width is stored per instance and honored by read-only app cards and overlays. Overlay columns stay consistent for sparse presets: two Camera instances each use one block, while a widened System occupies two blocks rather than stretching across the viewport. A narrow one-column layout clamps widened widgets to one visible column; there are no custom pixel widths. Resizing keeps live widget nodes and chart history intact.
- With no app running the board keeps its cards with empty values and stays editable. When an app starts, the
  cards fill in without reloading the page. The board repeats neither the Debug heading nor a running-status line; status lives in the header.

## Cards

Widget headers show only their titles, without repeated source-group subtitles such as Performance. The FPS widget uses matching Render, fps and Tracking, fps headline blocks with labels above one-decimal values; below them the average, 1% low, frame time, render time, hand latency, hand to display, hand drops and the page rate limit are rows like the Session widget's, label left and value right at the same text size, and average and low FPS keep the same precision. A widget shows -- for any number it does not have, such as every number while no app runs. Performance and Machine graphs share a bottom baseline, height and padding. Unconstrained constant sparklines are centered vertically, and Renderer rows share column widths so their graphs have equal lengths. The Debug
page's library still groups available cards by source. Open that page from the app menu to edit presets.

| Card | Source | Shows |
| --- | --- | --- |
| FPS | the app page (SDK), and the host for tracking and the page rate limit | Render, fps (the page's frames per second) and Tracking, fps (the host session's hand rate, as in the Apps header badge: green from 45, amber below, -- with hands off), then the average and the 1% low fps over the last 1024 frames, frame time, render time, hand latency, hand to display, hand drops (see [Hand to display and Hand drops](#hand-to-display-and-hand-drops)), the host's page rate limit and frame-time bars |
| Session | the host | uptime, build version, channel clients, hand state, tracking fps, hand count, size per eye, latency, the frame-rate governor's last change and what the inputs use |
| Machine | the host | CPU, GPU, RAM and VRAM as four full-width stacked meters with their totals, matching distinct colors in the bottom history graph, then a grey meter per local drive (C:, D:, ...) with its used and total space |
| Renderer | the app page (SDK) | three.js draw calls and triangles per frame summed over both eyes, geometries, textures, shader programs, eye size |
| System | the host | screen and refresh rate, window, GPU, CPU and cores, memory, operating system, display provider and its current view (2D or 3D), input providers |
| Camera | the input provider | a black preview tile with detections and centered neutral "No stream" text when the configured source is missing; configure Camera and IR/RGB using the instance's gear on Debug only |
Session's **Build version** shows the version the package was built with or, for a panel Run, the selected Build platform's version at launch. When the host does not know the version, the row shows `--`.

Camera settings are saved per widget instance in the preset, preserved across duplication/reload, and applied by read-only app cards and overlays. Two Camera instances can display separate devices or IR/RGB modes. Packages retain frozen snapshots; explicit choices in an authenticated running app may change its own overlay. Camera source captions sit inside the preview, so the bottom padding matches the other cards. Empty app profiles read **No widgets added.**; the empty editable board reads **Drag widgets here.** using the shared centered empty-note style.

Camera choices come from published stream labels, not automatic device discovery. Providers should give each camera a stable shared name with IR/RGB (or colour) suffixes; ambiguous unlabeled streams stay separate rather than guessing which device they belong to. IR/RGB switching filters actual image formats and never substitutes another camera or mode. Each tile retains its dimensions; streams expire after two seconds without a frame, and disconnecting clears cached images and camera choices. These controls select a preview only and do not activate hardware.

Values are coloured by the thresholds their source declares (green, amber, red). Machine uses distinct series colors for its bars and matching graph traces; drive bars are neutral grey and have no trace; CPU/GPU threshold colors remain on measured numeric values; missing measurements never add an unavailable row. Machine history normalizes values to percentages and fits the recorded range to the full graph height; meter fills retain their absolute percentage scale. The lows are the average fps of
the slowest 1% and 0.1% of the last 1024 frames (at least one frame each). The Cameras card turns the input's
image streams on while it is shown and off when no card shows it; the app does not restart. There is no separate
Cameras toggle any more.

Installed plugins may declare additional data-only cards, listed under their plugin title even before an app
runs, but disabled plugins are hidden from Widgets. A plugin declaring a Capture topic appears beside Cameras, while other plugin topics retain their source grouping. Already saved board cards remain dimmed when unavailable. Reasons stay in accessible card metadata, never in Widgets or yellow widget footers. Missing measurements use dashes; stopping/disconnecting clears plotted history and camera pixels without collapsing their space.
Apps can declare their own topics through [`runtime.debug`](../packages/sdk/README.md#app-debug-topics); Widgets lists
such a topic under **App** once a preset holds it; the list does not change while an app runs. Presets keep unavailable topics rather than removing them.

Nothing is sampled or sent while no card shows a topic: an app with no visible FPS card does not measure frame
statistics.

### Choosing a widget's items

The gear on a **Widgets** row lists that widget's items in card order; untick one to leave it out of every card of that
widget in the preset, and tick it to show it again. Each change shows at once on the board.

| Widget | Items |
| --- | --- |
| FPS | Render, fps; Tracking, fps; Average; 1% low; Frame time; Render time; Hand latency; Hand to display; Hand drops; Page rate limit; Frame-time bars |
| Machine | CPU, GPU, RAM and VRAM (each also leaves its trace out of the graph), Drives, History graph |
| Session | its rows, and **In use** for what the inputs and the app report they use |
| Renderer, System and plugin or app cards | their fields |
| Camera | none, so its row has no gear |

The choice is a board edit like a width change: with a saved preset active it moves the board to its Custom values, and
**Save preset** stores it in the preset (template); duplicating a preset keeps it. Every item is shown by default, also in
presets saved before. The app page and console **Debug** cards, the in-app overlay and packages leave the same items out;
cards of several presets shown together keep their own preset's choice. An app built with an older runtime refuses a live
overlay change whose cards leave items out until it is rebuilt.

### What the inputs use

A hand input's plugin setting can say what a run actually uses through `inUse`, the same declaration that adds a chip to an
app's Hands section. When its pattern is fixed text around one group of fixed choices, such as
`^Hand models run on (CUDA|TensorRT|TensorRT \(partly\))$`, the panel lists each status line that pattern matches and the
text it shows, and the run's host config carries them for the selected inputs (`inUse`). The host shows the last matching
line an input reported as a Session field (`inUse1`, `inUse2`, ...) under the setting's label, on the Session card. The FPS
card does not repeat it. It also shows the fields the app publishes on `app.in-use`, such as **Scene detail** reading High,
Medium or Low, after its own rows, so a run that fell back to a lower level shows it. The card shows no such rows until an
app publishes `app.in-use`; the FPS card shows none. A pattern of any other shape, such as one matching a version number, shows only in the Hands section.
Packages carry the lines too.

Machine, Renderer and System tell a CPU limit from a GPU limit, a memory problem or an expensive scene:

- **Machine** figures are system-wide, as Task Manager shows them, not only this app. GPU load is the busiest engine
  of the adapter the host renders on, and video memory is that adapter's dedicated memory. CPU and GPU load need two
  samples, so they appear one second after the card is shown. A figure this machine cannot measure stays dimmed with -- (logged once in the app's log) while the others keep updating. Packaged apps measure it too.
  Drives are the fixed drives with a letter, each volume once under its own letter: internal disks and most external
  ones, not removable, optical or network drives, and no alias letter such as a `subst` of another drive or a second
  letter for the same volume. Used space is the total minus the free space, as File Explorer shows it, read with the
  other figures once a second on the host's own thread. A drive the host cannot read, such as a locked encrypted one,
  has no row; while no app runs the rows stay in place with --.
- **Renderer** counts every eye pass, so a 3D frame of 100 draw calls per eye shows 200. The SDK reads the
  renderer's counters and never changes its settings: an app that turned off three.js automatic counter reset keeps
  its own counters, and the card shows the per-frame difference.
- **System** is sent once when the app starts and again when the view switches between 2D and 3D. Providers are shown
  by their provider names.
- Not measured: per-process figures, temperatures, history export, and machines other than Windows.

## Presets

Presets live in the selected workspace, `config/plugins/debug/presets.json`, so every browser sees the same presets
and card order. The sliders-style Presets icon opens the same shared menu as Hands. Choose a preset, use Add preset, or right-click a row to rename, duplicate or delete. Drag any row (or use Alt+Up/Down) to reorder it, including built-ins. Moving a row changes menu order only: the saved default and the order used to compose an app's layouts do not change. **Reset to defaults** restores the built-ins (Performance, Cameras, System) while keeping your own presets and order. Built-ins that are still there are restored in place; deleted ones come back as new presets. If all 64 places are taken, it asks you to delete some first. Saves are atomic: an interrupted save leaves the previous file readable. A file that cannot be read
shows the built-ins with a notice; the next save keeps a copy as `presets.corrupt.json` and replaces it. Two
browsers or panels editing at once never overwrite each other: the later save reloads the current presets instead.
The panel gives every preset its id and never uses one twice, so an app can never come to show another preset than the one chosen for it.

The right-hand sidebar has **Widgets** and **Overlay** tabs, plus the shared preset-menu icon at the right edge. Inline naming retains the menu's dimensions and has Apply/Cancel icons, Enter and Escape.
It fits the active tab's content beside the framed widget area on desktop, with a viewport cap and internal scrolling for long content, and
stacks below it on narrow screens.
Drag its divider to resize it, use Left/Right arrows (Shift for larger steps), or double-click to reset. Debug and
Hands remember their widths independently in this browser. Idle library checkboxes show no repeated run-state messages.

The header's centered **Play/Stop** controls a dedicated background diagnostic app, not the selection on
**Apps**. Its tooltips are exactly Start and Stop. The host stays hidden, uses only the desktop renderer, and starts
no hand provider, camera or platform. A small animated three.js scene cycles real visible meshes, varying draw calls and triangles while reusing bounded geometry, texture and shader resources. Measurements are never fabricated; machine, session and system values come from the native host. Stop closes the hidden host through normal window shutdown rather than waiting for forced termination. No user project is created or changed. A normal app already
running must be stopped explicitly; Debug never replaces or stops it. Pending actions disable repeated clicks.
Opening Debug never launches anything. Leaving Debug or hiding its browser tab stops the graph-preview session, including pending preparation, without stopping ordinary app runs. The explicit first Start may prepare an outdated native host only, through
the normal job dialog, without building apps or refreshing unrelated service caches.

Fresh apps have the in-app overlay off. Which presets an app shows and whether the overlay shows in it are saved by the panel, not by the browser, so every browser and the next Run and Build use them. See [Per-app presets](#per-app-presets).

The shared Start/Stop buttons retain a visible background and border when idle, with distinct hover and keyboard-focus states.

Apps, Hands and Debug use lowercase header lifecycle badges such as **not started**, **starting**, **running**, **stopping** and **stopped**, always after restart, rebuild and update indicators. Debug shows **busy** if another app owns its host.

The built-in **Performance** preset shows Performance, Renderer, Session and Machine, **Cameras** the camera images and **System** the System card.
Presets already saved in the workspace keep their cards; the new cards are in the library, and **Reset to defaults**
applies the current built-ins.

## Per-app presets

An app's Run settings name the Debug presets its overlay shows by id. They are chosen in the app's
Runtime card, **Debug → Presets**: a multi-select of every Debug preset in the editor's order, any number checked. The
console's **Debug** tab shows their widgets only; it has no chooser. The presets, whether the overlay shows them,
**Debug → Overlay**, and **Debug → Close button** are part of the app's Run settings and of its Desktop Run presets: a
change shows Custom, **Save preset** keeps them, choosing a Run preset applies them and **Reset to defaults** clears them.
Turning Overlay off keeps the presets. With no preset checked, Overlay reads Off and cannot be turned on, also when a Run
preset turns it on. The settings file keeps its earlier key names (`debugLayouts`, `layoutIds`).

An app whose values, or a Run preset whose record, hold no Overlay or Close button choice, such as one saved before they
were Run settings, uses the app's own: the Overlay this computer kept for the app before, and the Close button of its
`app.json` (a bundled app's personal choice). Nothing of it is rewritten.

- **Several presets** show as one overlay: saved layout composition order, then card order. Changing menu order alone never rearranges the overlay. Every card is its own widget, also when two presets
  hold the same card, and a camera card keeps the camera of its preset. Together they may hold at most 64 cards. With more,
  Run, Publish, Build and a live change are refused with the count; nothing is dropped. Choose fewer presets, remove cards, or turn the overlay off.
- **A deleted preset** stays named in the saved settings and is skipped: Presets no longer checks it. Nothing takes its
  place, also not a new preset of the same name or a built-in that Reset brings back: those have ids of their own and are
  offered unchecked. Deleting one of several presets keeps the overlay as it was; with no preset left there is no overlay.
  A Debug library that cannot be read deletes nothing.
- **Emptying the presets** (unchecking the last one, or applying a Run preset with none) saves Overlay Off with the
  change, or before it is answered when the overlay is the app's own from before. Checking a preset again, also after its presets were deleted, leaves Overlay Off until it is switched on.
- **While the app runs**, Presets and the switch change that run only. Nothing is saved, and the next Run starts with the
  saved choice again. To change what later runs show, stop the app first. Widgets in the console stay when the overlay is off.
- **Saving a preset while the app runs** changes its overlay at once, with no restart, when the run shows that preset:
  **Save preset**, a rename, a deletion or **Reset to defaults** can redraw its cards
  as the next Run would show them, and deleting the only preset it shows takes its overlay away. Board edits not yet saved
  as a preset, other presets and the Overlay tab's options leave its cards as they are. A save that would take the run past
  64 cards leaves its overlay as it was. A run started with the overlay off stays off, and a preset picked in the app's
  toolbar gives way to the saved presets when one of them changes.
- **Without the Debug plugin**, an app whose overlay is on does not start or build until the plugin is enabled or the overlay is turned off.

Before anything is saved in Debug, the built-in presets are only shown. The first choice for an app, or the first edit, stores them.

## In-app overlay

In a hosted app, press **Ctrl+D** to show or hide its debug preset. It starts hidden on every launch. Showing and hiding fade the overlay in and out, and choosing another preset in its toolbar fades the cards out and the new ones in while the toolbar stays; each fade takes about a fifth of a second and changes only opacity. With the system's reduced-motion setting each change is immediate; on Windows that setting is **Animation effects** turned off under Accessibility, Visual effects. The host
handles the shortcut even without Keyboard input and does not forward the matching key to the app. Turned off, the overlay is unavailable and packages leave it out. The managed shell's reserved shortcut has no visible effect while Debug is unavailable. Browser-only previews do not have an overlay.

The Debug page's **Overlay** tab edits shared defaults for every preset: **Position**, **Bar position** (Top or Bottom), **Opacity** (a linked 0–100 percent stepper and slider) and **Size** (small, medium or large). Position has independent vertical Top/Center/Bottom and horizontal Left/Center/Right groups separated by a divider; Top + Right is valid. Legacy left/right and fill positions remain readable. Bar position puts every app's toolbar at the top or bottom edge of its output, in 2D and in each 3D eye; it starts at Top, also for settings saved before it existed. A bottom toolbar opens its lists upward, and cards placed at the bottom sit above it. Only this tab and its dialog set Bar position, and packages keep the one they were built with. Each overlay row follows the horizontal Position choice, even with just one card. Cards keep the board order and stable one-/two-block widths. Widgets are read-only and pass pointer input through to the app; the toolbar alone consumes interaction. Where the app draws its own cursor (every style in 3D on a woven display; Ring, Ring with hover dot and Arrow elsewhere), a widget does not hide it: over a widget the cursor is drawn above the overlay, in 2D and 3D.

A running managed app takes every Overlay change at once, with no restart: a shown overlay redraws in place, and a new
**Shortcut** shows and hides it from then on. The gear on the Runtime card's **Debug** tab opens the same Overlay
settings in a dialog, without the Widgets, and its changes reach a running app the same way. Packages keep the options
they were built with. A saved preset the run shows reaches it at once too (see [Per-app presets](#per-app-presets)).

The running overlay toolbar offers **Preset**, **Position**, **Size** and **Opacity**. These controls change only the current run, not workspace defaults or packaged snapshots. A later change in the panel
replaces the toolbar's choice for the options it changed; the others keep it. Presets are available only through the managed run's authenticated bridge, and the Preset list offers only the presets the run shows: those checked under **Debug → Presets** when it started, or those chosen for it in the panel while it runs, never the rest of the library. A packaged app offers the preset it was built with. Dropdowns are rendered in the DOM rather than host OS popups, keep focus moves inside the control from closing options before real mouse clicks, and reserve the longest option's width (including combined Position labels) so selections do not shift the toolbar. Preset names are fetched before initial toolbar sizing. Sliders/steppers reuse portable design-system primitives. Size scales the toolbar as well as the widgets. Opacity sets the toolbar's background and outline as it sets the widgets', the Camera widget's image area with no stream included; the toolbar's dropdowns and number field keep their solid background. Below 50 percent the overlay's text and labels move toward white as Opacity falls and are all white and shown in full at 0, so they stay readable over the scene: a widget still waiting for readings is dimmed less as its text whitens; values colored by their state, such as a slow frame rate in red, keep their color. Machine's meters take the new color with their next sample. The overlay also grows with the app's output height, so it covers the same share of every display: Medium draws at its normal size on an output 1080 pixels high and at twice that on a 2160-pixel (4K) output, in 2D and in each 3D eye, with the same cards per row. Small and Large multiply that size; outputs lower than 1080 pixels keep the normal size. An isolated shadow root prevents an app's scene-canvas styles from moving charts out of their cards. In 3D, identical sheets appear in both eye halves at screen depth;
switching to 2D leaves one sheet. Both eye mounts share a single topic connection. On a 3D display whose mouse spans the
whole panel, such as a woven display, the mouse uses the toolbar where both eyes show it, and the app's cursor
is drawn above the toolbar in both eyes, as it is over the widgets.

**Debug → Overlay → Shortcut** records keys after clicking its button. Use Ctrl or Alt with a key
(including navigation or punctuation keys), or a function key alone (Shift is optional). Escape, bare letters and OS-key combinations
are rejected without replacing the previous value. Canonical values look like `Ctrl+KeyD` or `F12`. The Debug
page displays readable labels such as **Ctrl+D**, while storing canonical key codes. A running managed app uses a new shortcut at once, and a package uses the one saved when it is built. A running host
built before live shortcuts keeps its shortcut until its next start. The Apps Debug switch controls availability, not visibility: the shortcut shows or hides an available overlay. Managed runs keep the shortcut registered so availability can change without enabling Keyboard input.

## Close button

**Debug > Close button** (per app, off by default) shows an X in the app's top-right corner that closes the app: in a
fullscreen desktop run or a station build the host process ends, so a station agent starts it again. The choice is saved
in the app's project file (`closeButton`, true or false once switched, so off also overrides an app whose code turns it
on), and its packages ship with it: an embedded package in its page, a package that opens the published app in the address
it opens. A bundled app keeps it as a personal choice. A
browser run and a windowed desktop run do not show it (see the SDK README, Close button).

## Hand timeline

The Debug console does not start, summarize, or download a hand timeline. Diagnostic tools can opt in for a single managed Windows desktop run by sending `handTimeline: true` with the run settings receipt to `POST /api/projects/<id>/run`. Ordinary **Run** never collects it. Capture stops after 60 seconds or when the app stops. Read its status and capture ID from `GET /api/run`, then download the latest completed capture for that app from `GET /api/projects/<id>/hand-timeline/<capture-id>`. This does not change settings, Debug presets, or packages. The background Debug app, browser previews and headset runs are not timeline targets. Rebuild the host and the app's runtime to include page admission, draw timing and wrist positions. The [PC checks](pc-checks.md) script's `delay` and `sync` checks capture and summarise one on the PC with the cameras.

The JSON download contains only run-local numeric IDs, clock readings, counts and wrist positions. Each record is `[kind, a, b, c, d, qpcMs, endOrTargetMs]`. Two kinds add the wrist's x, y and z in micrometres in the panel frame, the only joint the timeline holds: a drawn wrist (17) for each hand the page drew, with the page document, the draw's ID, the hand's ID, 1 when the hand was coasting, the draw start and the display target the hand was predicted to; and a tracker wrist (18) for each hand of a pose the page admitted, with the page document, the pose's sequence, the hand's ID and the pose's capture time. Comparing the two shows how evenly the drawn hand steps while it moves. Use it to compare per-camera, raw input, live channel, admitted hand and draw rates and p50/p95 gaps. Pose age uses the observation anchor and is not the age of predicted geometry. Direct previous raw inputs to prediction are separate from anchors; a recursive-state flag is not an exhaustive dependency list. Replay and unsupported pose processing do not inherit live pose IDs; an unmapped sample target is unavailable. Providers can opt into ABI 1.3 camera arrival, frame-set and inference timing. Older providers still have before-drop raw publication timing. An arrival is host callback time, not the sensor exposure time.

Native accelerated paints, copies, observed copy completions and Presents have a separate exact-ID chain. The pinned browser does **not** expose the compositor identity needed to attach a draw to that chain. There is no estimated draw-to-paint or hand-to-display value; a partial copy leaves whole-image attribution unavailable even inside the native chain. DXGI sync, when matched by Present count, is not panel scan-out. Copy completion is first observed by nonblocking polling, not GPU execution duration. Failed Presents and reuse do not count as distinct matched images.

Records are bounded (131,072 per run, 65,536 page IPC records per document, 16 in-flight copy queries, and 16 distinct IDs for each type of per-draw dependency). The export reports drops and unmatched counts. The camera-to-raw summary deduplicates set membership and evaluates at most 65,536 pairs; it reports how many candidate pairs were omitted without removing source records. The renderer IPC tail is unknown at cutoff because there is no end-of-stream acknowledgement; the page IPC limit can also truncate it. Zero reported drops means no counted drops, not a fully drained renderer queue. A crashed host or timed-out writer may leave no completed export; the panel marks that capture unavailable instead of treating it as empty. No camera images, device identifiers or joints other than the wrist are collected.

For A/A overhead checks, run the same app/build, scene, window size and deterministic input with the timeline off and on. Use the same independent measurements in both, warm up, compare equal steady windows, counterbalance the order and repeat off/off to gauge noise. Compare rates, p50/p95 frame gaps and CPU draw time as well as enabled join/loss counts; do not treat a healthy FPS as proof of healthy hand cadence.

## Display lead

Hands and a 3D display's eye poses are predicted to the moment the frame lights the panel. After every presented frame
the host sends the page channel message 26: the median delay from a page frame's copy to the vblank that first showed it
(over the newest 64 frames), how many frames it covers, whether the host starts page frames itself, and the newest four copy
times. The host measures it on every run from DXGI frame statistics, the same vblank time the hand timeline records, without
GPU queries; a Present that repeats a copy or shows black is not counted, and a resize starts over. `[host] page painted`
adds it as `copy to vblank` once frames are measured.

The page matches each draw to its copy: at the browser's own timer the first copy at least three quarters of a frame
interval after the draw ended (the copy right after a draw still shows the previous one), and with frames the host starts the
first copy after the draw. Its lead is its median sample-to-copy time plus the host's delay plus 8 ms of scan-out, at most
150 ms; the app's `displayLatencyMs` is used until both sides have 8 frames. The hand timeline's `look-ahead used (ms)` row
shows the lead, and its `sync-target` rows, the vblank minus the time the hands were predicted to, read about -8 ms (the
scan-out) when the lead is right.

### Hand to display and Hand drops

Beside Hand latency the FPS card has two more hand readings. **Hand latency** ends when a tracked hand reaches the page.
**Hand to display** is the median over the last second of the time from the pose's camera frame arrival to the display refresh
that shows it: Hand latency, plus the time the pose waits before a page frame samples it, plus the page's share and the host's
measured draw-to-vblank delay (see the display lead above). It is good at 60 ms or less and warns at 100 ms or more. It still
excludes the camera's exposure and the panel's scan-out, and it shows -- on a run where the host gives no measured delay. Only
the newest pose each page frame found counts; a pose a newer one replaced before a frame sampled it never reached the screen.

**Hand drops** counts, over the last minute, the times a tracked hand went missing from the tracker's results and came back within
the page's hold (`graceMs`, 400 ms). Each is a freeze of about the gap on screen. A hand missing longer than the hold is a lost
hand, not a drop. It reads -- until the first hand result arrives.

Eye poses are filtered once per host message, at the time the host polled them, and each eye is predicted from that poll to
the frame's display time from its velocity (low-passed at 4 Hz), at most 100 ms ahead. Below 5 cm/s nothing is predicted and
from 10 cm/s fully, so tracker noise never moves a still viewer's picture; a stale pose (no tracking, or the fixed pose of a
2D view) is not predicted. A WebXR headset predicts its own poses and gets no lead.

## Packages

Build package freezes the app's selected presets, the overlay options and the current shortcut into `app.json`.
Hosted pipeline targets receive checked standalone `app/app-debug/cards.mjs`, `client.mjs`, `dom-controls.mjs`, `topic-sources.mjs`
and `charts/index.js` files; legacy publication staging retains `app/xrb-debug/` paths. The pipeline declares and hashes all four files and normalizes
only their generated config paths, without relaxing non-app leak checks or rewriting library source bytes;
no panel, workspace paths, preset editor or dependency installation is needed on the destination machine.
The overlay loads these libraries only on first show and watches topics only while visible. A package built
with the overlay off, or with no preset left, contains neither debug configuration nor those library files. WebXR packages contain no native overlay.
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

## Frame-rate governor

A camera tracker and the page can compete for the same GPU. **Sync render with tracking** starts with a 60 fps page limit.
The host checks each running provider that reports inference timing (`hand_timing_v1`) separately, not the fastest
input shown in the header. Tracking at or above the tracking target, the **Tracking, fps** stepper (default 45 fps), is green, even if inference takes more than 10 ms.
A target above 58 counts as reached at 58 fps: a tracker beside a drawing page gives 55 to 59.5 fps even when the camera gives 60,
so a higher target would keep the pressure on for good. Slow visuals,
a missing tracker, a single dip or a low-rate camera with short inference do not trigger a cut.

The two main steppers are not one 60 fps budget. **Render, fps** is the lowest page rate Sync may cut to, a hard floor.
**Tracking, fps** is the tracking fps below which Sync acts. The page clock and the cameras each run at up to 60 fps and share the GPU.

### Baseline and cuts

The host keeps a baseline for each input: the tracking fps it gave with the page at the full 60 fps limit and frames on the clock,
which is what Sync off gives. It reads the baseline over a clean 3 second window (full limit, no cut or trial settling, frames on the
clock) and keeps it while a cut or following changes things. A new cut waits for the first baseline, so the first cut comes about three
seconds after tracking starts.

For sustained tracking below the target (at least two results and half a second of inference in a one-second window,
held for a second), the host tries lower limits from 60 fps down by the **Rate step, fps** (default 15 fps, so 45, 30), down to the
render target, the **Render, fps** stepper (default 30 fps), which is a limit of its own when it falls between them. A Rate step of 5 tries 55, 50
and so on: each cut gives up fewer frames, and reaching a low render target takes more trials. It skips limits that cannot slow the measured
page. A cut is judged on the 3 seconds after the page has had one second to settle at the new limit, a window that no following trial
overlaps. The host keeps it only if tracking gains (a move into green, a gain of at least 3 fps, or a substantial reduction in
95th-percentile publication gap or pose age at comparable rates) and that window ends no lower than the baseline, less 1 fps for
whole-result counting. Otherwise it restores the prior limit before trying a different one. Plain harm in the first seconds ends a trial
sooner. A page already at the render target or slower gets no further cut.

Once tracking recovers the host tries one higher limit at a time. It reverses harmful trials and spaces out retries,
up to 48 seconds. It also checks whether a previously useful cap still helps when green is unreachable. Three seconds
without inference restores 60 fps. See **Debug → FPS → Page rate limit** and
**Debug → Session → Frame governor**, or the `[host] frame governor: page` log, for limit changes. A limit is not a measured frame rate.

### Page frames in step with tracking

A host that starts with the switch on and a hand input selected also drives the page's frames itself (external begin frames), and its swap chain
wakes the main loop on a frame-latency wait instead of blocking in Present. Browser frames are fixed at browser creation,
so a switch turned on after launch changes the limits only; a switch turned off later leaves the host driving frames at
the page limit. With the switch off at launch, or with no hand input, the page keeps the browser's own 60 Hz timer and the host blocks in Present as before. Each input is judged on its own, as the governor judges it: the slowest starved input is the one followed.

The host issues frames on a clock at the page limit. Following is guarded: it is tried only after the input has run on the clock for
3 seconds (the reading the trial is judged against), the governor has had one more second to cut the page rate first, and no cut is being
judged. When a live tracker (a pass within 250 ms) stays below the tracking target while busy for 1.5 seconds, the host starts one page
frame per tracking pass, no closer than the page limit allows and never later than the render target allows. That frame starts when the pass's
hand frame is published, so it draws that pose, not at the pass's timing event before it; a pass that publishes no hand frame still gets its
frame 8 ms after its timing event.

Following is a trial too. It is judged on the 3 seconds after it starts, and the host keeps it only if tracking beats the clock's reading
by 3 fps (or reaches the target) and does not end below the baseline, less 1 fps. Otherwise it returns to the clock and retries
after a backoff of 6 seconds that doubles to 60. A kept mode is checked against the clock every 15 seconds: frames go back to the clock for 3.5 seconds, long
enough for the governor to read a new baseline, and following resumes only if it still beats that reading. Tracking at 58 fps or more for five seconds also returns it to the clock, and the next
probe waits 30 seconds. The governor holds new cuts only while the first window of a following trial, or a clock check, is judged; waiting to
follow holds nothing, and the pacer does not follow while a cut is judged. The `[host] pacing` log line, every five seconds, gives the mode (clock or one frame per tracking pass),
page frames issued per second, tracking passes per second and mean pass time; `[host] page painted` gives the painted
rate and the measured copy-to-vblank delay ([Display lead](#display-lead)). The clock does not wait for display slots, so a display slower than the page limit does not halve the page, and the
host asks Windows for 1 ms timer resolution while it drives frames. The browser's own frame rate setting is twice the page limit while the
host drives frames: the browser drops a frame that reaches it sooner than one period of that setting after the last frame
it kept, and it times each frame by the moment the host started it, so a setting at the page limit would drop the frames
that the loop's wake-up jitter starts a little early. The clock catches up after a late wake but never starts two frames closer than
half a page interval. If frames still overlap passes because of the browser's
frame latency, the tracker would have to wait for the frame to finish, which needs the page-frame signal described at the end of this guide.

The desktop **Runtime → Render → Sync render with tracking** launch choice is saved as `plugins.desktop.frameGovernor`,
and the **Render, fps**, **Tracking, fps** (both 20 to 60) and **Rate step, fps** (5 to 15) steppers of its **FPS** section,
which move in steps of 5, as `frameGovernorMinFps`, `frameGovernorTargetHz` and `frameGovernorStepFps` beside it (the key keeps its name; its
value is tracking fps); the host also
reads them at the config's top level, where a packaged app keeps them.
`--frame-governor=off` or `"frameGovernor": false` in the config file also disables pacing. Off requests no timing
for the governor; opt-in hand timeline capture is unaffected.

The governor and pacer tests run without the browser: `frame-governor-tests` (CEF-free) or `host-tests frame-governor`. They include a proxy
tracker that starts its next pass at once when it ends late and sends its timing event before the hand frame, like a camera hand tracker plugin,
on a GPU shared with page frames. With it, Sync on matches or beats Sync off, and Render 45 with Tracking 60 settles at 50 or 45 fps.

While a desktop app runs, use the same switch to compare **On → Off → On** in one scene. Off restores the normal
60 fps limit, not a guaranteed frame rate. On starts fresh timing windows. Frames of an app launched with the switch on
stay host-driven throughout, so that comparison does not include the browser's own timer; launch with the switch off
for that. The panel waits for the host to report the
applied setting and limit; a host without live control keeps the switch locked. Stop discards the override, including
when the original launch choice was Off. The switch does not restart providers or change Render quality.

The steppers work the same way during a desktop run: the panel writes `t<render target>,<tracking target>,<rate step>` and a newline to the host's
control pipe, the host starts again from 60 fps with fresh timing, and the panel shows the values once the host reports
them. A host that does not report all three values keeps the steppers locked until Stop.

### Presenting at the next refresh

A run with a hand input shown on a display and Sync render with tracking off presents each page picture at the next display refresh.
`--present-next-refresh=off` keeps the blocking Present for one run, as every run had it before; only the panel's run call with `presentNextRefresh`
false passes it, so a Run from the panel and a packaged app, whose host starts without it, both get the default. With it off, the host blocks in
`Present(1, 0)` for the refresh the swap chain is behind (15.9 ms in the Dec 22 PC capture) and the picture then shows one refresh after the call
returns. Otherwise the swap chain is waitable, the main loop sleeps on the frame-latency handle and on CEF's own request for work (the browser's
external message pump), and `present_gate.h` sends the picture as soon as a new page paint has been copied and the swap chain has a free slot, with
`Present(0, 0)` on the flip chain (no tearing flag) so a newer picture replaces one still queued and none waits behind another. Every Present takes a
slot signal, the first pass included. When no paint comes, the last picture goes out once the slot has been free for one refresh. A window that never
frees a slot still runs its frame pass every 100 ms but presents nothing. Every 5 s the host logs `[host] presentation mode composed|overlay|none`
from DXGI's media statistics (`none` is a direct flip), so whether the window is composed is read, not inferred. Page frames stay on the browser's own
timer.

With Sync render with tracking on at launch the next-refresh present changes nothing: the host already waits on the swap chain and presents on its
own clock. A run with no hand input, the hidden diagnostic renderer (`--background=on`) and an icon render keep the browser's timer and the blocking
Present. `presentgate::Path` makes this choice, and the host logs one `[host] present ...` line at start that says which path it took and why.

It became the default after PC check `present` on Dec 25, on one PC whose window the display took on an overlay plane: present to sync fell from 32.6
to 16.5 ms and sample to sync by 11.6 ms, page fps stayed at 60, and the refreshes that repeated a picture fell from 224 to 5 of about 3000. Copy to
present rose from 0.2 to 4.1 ms, because a copied picture now waits for the slot that opens at a refresh instead of inside Present.

The hand timeline reads both paths the same way: its Present events keep the page copy they show, so the present call, present to sync and the
count of refreshes that repeated a picture (PC check `present`, [PC checks](pc-checks.md)) compare them directly. The panel's run call takes
`presentNextRefresh` and `syncRender` booleans for one run; no saved setting changes.

### Telling a tracker when a page frame's copy is done

An input plugin built against plugin ABI 1.4 or later (`native/plugin-sdk/include/xrb_plugin.h`) may set the optional `page_frame_done` member
at the end of its `XrbInputApi` table. The host then places a D3D11 event query after each page frame's GPU copy in `presenter.cpp` and calls the member
once per frame, in frame order (`frame_id` counts up from 1), from its main loop. The call carries a status, the host clock when the
frame was queued (`submitted_ms`) and when the host saw the status (`done_ms`). The host reads the query when the main loop next runs,
so `done_ms` is later than the copy finishing by up to that loop's gap. While a frame is waiting the loop looks again every millisecond (about 1 ms with Sync on, where the host runs a 1 ms timer; up to the system timer tick, about 15.6 ms, without it); with none waiting it sleeps up to a display frame slot, or 100 ms for a window that takes no frames.

- `XRB_PAGE_FRAME_DONE`: the host's copy of the page frame has finished. This is the copy, not everything the GPU does for the page.
- `XRB_PAGE_FRAME_TIMED_OUT`: the query had not finished at the first read 100 ms or more after the frame was queued. The host does not
  wait on a stuck query, but the report is no sooner than the loop's next read, and the loop does not read while it only presents black frames at shutdown.
- `XRB_PAGE_FRAME_LOST`: the host could not read the query, or needed its slot for a newer frame (16 frames at once).

Plugin ABI 1.5 appends `after_hand_pass` (with a reserved word) to the event, which makes the struct 40 bytes. It is 1 when the host started the frame
because a tracking pass had published its hand frame (Sync render with tracking, once frames follow passes), and 0 for a frame the host
started on its clock, for a Render-floor frame (the minimum page rate's interval passed with no hand frame published), for one that stopped waiting
for the hand frame (8 ms), and for a frame the browser's own timer made. The host marks the
frame when it starts it, and the next copied frame carries the mark. A plugin reads the field only where `size` reaches it
(`size >= offsetof(XrbPageFrameDoneV1, after_hand_pass) + sizeof(after_hand_pass)`); a 1.4 plugin sees a larger `size` than it was built with and ignores the tail.

A frame never reports before an older one. The call runs on the host's render thread, so a plugin returns quickly and only wakes its own
thread. A plugin caps its own wait for the signal (at most one camera interval) and never blocks on it. The host makes no query while no running input sets the member, and a plugin built against ABI 1.0 to 1.3, whose table ends
before the member, loads and runs unchanged. The `host-tests` page-frame tests cover the order, the
100 ms limit, a failed query, overflow, the table size rule and the `after_hand_pass` value and struct size; the frame-pacer tests cover when the pacer marks a frame as following a hand pass (and the Render-floor and publish-wait cases that it does not). A real-host check in `host-tests` runs `app-host.exe` with the test input
(`--plugin.tinput.pageFrames=true`, software frames) and reads the ids, statuses and delays the presenter produced from its log, that every frame reads `after_hand_pass` 0 (the test input publishes no hand timing, so the pacer starts every frame on its clock), and that no call
comes after the input stopped.
