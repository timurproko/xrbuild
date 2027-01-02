# debug-module Specification

## Purpose

Describes debug topics on the host channel, the Debug page that composes live diagnostic cards into workspace presets, and how each app selects a preset shown on its page.

## Requirements

### Requirement: Debug topics carry data only

A publisher SHALL declare a debug topic with a title, group, kind and fields, and SHALL send values for it without naming a widget, layout or code. The supported kinds SHALL be `metrics`, `record` and `images`. The Debug module alone SHALL decide which card shows a kind, and its cards SHALL draw charts only through the shared chart library.

#### Scenario: Generic card for a declared topic
- **WHEN** a publisher declares a `metrics` topic and sends values
- **THEN** the library lists a card for it and the card shows each field with its label, unit and recent history

#### Scenario: Malformed or unknown data
- **WHEN** a message has an unknown kind, an undeclared topic or an oversized payload
- **THEN** it is ignored, logged once, and other topics keep updating

#### Scenario: Topic outside the publisher's namespace
- **WHEN** the page publishes a topic that does not start with `app.` or `core.`
- **THEN** the host rejects it and forwards nothing

### Requirement: Debug data flows only while watched

The host SHALL retain the newest declaration and value per topic, replay declarations to a client that connects later, forward a topic's data only to clients watching it, and tell publishers whether a topic is watched. An unwatched topic SHALL NOT be sampled or sent.

#### Scenario: Nobody watches
- **WHEN** no client watches any topic while an app runs
- **THEN** no debug data messages are sent and the page does not sample frame statistics

#### Scenario: Late client
- **WHEN** the Debug page opens after the app started
- **THEN** it receives the declared topics and, after watching, current values

#### Scenario: Camera streams follow watching
- **WHEN** a client starts and later stops watching the camera topic
- **THEN** the input provider's image streams are turned on and then off without restarting the app

### Requirement: Core publishes frame, session and camera topics

Core SHALL publish a frame topic (render fps, frame time, average, 1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking fps, hand count, eye size, hand latency, page rate limit, the frame-rate governor's line with its last change, or off, and a field for each value the selected inputs report they use) and a camera topic with the input provider's image streams.

#### Scenario: Frame lows
- **WHEN** an app has rendered at least 1024 frames while the frame topic is watched
- **THEN** the FPS card shows average fps and the 1% low of those frames, coloured by the declared thresholds, and no 0.1% low

#### Scenario: Tracking fps beside render fps
- **WHEN** the FPS card is shown and the session topic reports hands running at 44.96 fps
- **THEN** its headline shows Render, fps and Tracking, fps 45.0 in green, amber below 45 and -- with hands off, for an app built with any runtime version

#### Scenario: No camera stream
- **WHEN** the input provider publishes no image for a stream
- **THEN** the camera card shows that stream as having no stream

#### Scenario: Governor change on the Session card
- **WHEN** the frame-rate governor lowers the page rate while the session topic is watched
- **THEN** the Session card's Frame governor line shows the change with the tracking rate and inference time that caused it, and the Session card has no page rate limit row

#### Scenario: Page rate limit on the FPS card
- **WHEN** the frame-rate governor lowers the page rate while the FPS card is shown
- **THEN** the FPS card's Page rate limit row shows the new limit

### Requirement: Debug page composes a board of cards

The primary menu SHALL offer Debug when the debug plugin is enabled. The page SHALL show a board for the active preset and a library grouped by source. A person SHALL be able to add, remove and reorder cards. The Library SHALL omit disabled-plugin topics and empty groups without changing saved presets; re-enabling SHALL restore their palette entries while preserving saved instances.

#### Scenario: Add and remove
- **WHEN** a person adds a card from the Widgets palette and later removes it from the board
- **THEN** the card appears at the end of the board, then disappears, and the library reflects both states

#### Scenario: Reorder
- **WHEN** a person drags a widget by its centered grip or card body toward another widget
- **THEN** a full filled destination slot replaces the target contents without lines, outlines or grid movement, and dropping puts the widget in that slot and persists the order across reloads

#### Scenario: Keyboard reorder and cancelled drag
- **WHEN** a person uses arrow keys on a drag grip or cancels a drag
- **THEN** arrow keys move the widget one position and preserve grip focus, while cancellation removes the marker without saving

#### Scenario: No app running
- **WHEN** no app is running
- **THEN** the board keeps its cards with empty values and remains editable

#### Scenario: Unavailable source
- **WHEN** a preset lists an unpublished topic not owned by a disabled plugin
- **THEN** its card stays in place marked unavailable and its accessible metadata states the reason

#### Scenario: Library plugin disabled
- **WHEN** another plugin is disabled or re-enabled, including while its saved topic is still declared by a running app
- **THEN** its Library entries and empty heading disappear or return after the plugin event or page focus, while saved board entries remain unchanged

#### Scenario: Plugin disabled
- **WHEN** the debug plugin is absent or disabled
- **THEN** the menu has no Debug entry and the selected app's entire Debug block is hidden without an unavailable selector or explanation

#### Scenario: App running
- **WHEN** an app starts or stops while the Debug page is open
- **THEN** the Widgets list keeps the same groups, rows and order, without explanation lines, and while the app runs its rows keep their grip and still add widgets

### Requirement: Debug presets are stored in the workspace

Presets SHALL be stored in the selected workspace, not the browser. The menu SHALL select, add, rename, duplicate, delete and reorder presets and reset built-in defaults. A board edit SHALL save into the active preset. Menu position SHALL NOT choose the default preset or change the composition order of apps that use several layouts.

#### Scenario: Preset survives another browser
- **WHEN** a person edits or reorders a preset and opens the panel in another browser
- **THEN** the same presets, menu order and card order are shown

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults
- **THEN** Performance, Cameras and System return to their built-in cards and user-created presets remain

#### Scenario: Interrupted save
- **WHEN** a save is interrupted
- **THEN** the previous preset file remains readable

#### Scenario: Reorder a preset before the default
- **WHEN** a person moves a built-in or user-created row before the default using drag or the keyboard
- **THEN** menu order is saved while the default selection and the composition of multi-layout apps stay unchanged

### Requirement: Each app selects a debug preset

When Debug applies, the lower Debug section SHALL be the app's one editor for a set of workspace presets, labelled Presets as on the Debug page and in the app, and its overlay switch. With no presets selected, the overlay SHALL read Off and be disabled. Deleted preset references SHALL be silently removed from working and named selections. Recreating a name or restoring a deleted built-in SHALL NOT revive its former references. Presets and topic bindings SHALL remain separately owned.

#### Scenario: Fresh app preferences
- **WHEN** an app has no Debug layouts selected
- **THEN** the Presets picker is available if the library has presets and the Overlay switch is Off and disabled

#### Scenario: Presets label
- **WHEN** the person opens Debug in an app's Settings
- **THEN** the multi-select of presets reads Presets, the word the Debug page and the app's overlay toolbar use, and its messages name presets

#### Scenario: No duplicate app Settings controls
- **WHEN** the person opens Debug in lower Settings
- **THEN** it is the only app-settings editor for the app's layout set and its overlay enablement; the console does not keep a competing single-profile editor

#### Scenario: App with its own preset
- **WHEN** the person selects two layouts and starts an app using them
- **THEN** the app's debug presentation follows the admitted layouts and does not replace them with a global default

#### Scenario: App set to None
- **WHEN** the person unselects every layout
- **THEN** the picker reads None and Overlay reads Off and is disabled, without a replacement layout or empty overlay subscription
- **AND** an acknowledged saved edit clears app-local enablement; reloading and selecting a layout keeps it Off until the person turns it On explicitly

#### Scenario: Re-enable Debug
- **WHEN** the person turns Overlay Off while at least one layout remains selected
- **THEN** the layout choices remain selected and the Overlay switch stays enabled for a subsequent explicit On

#### Scenario: Matching profile lists
- **WHEN** the app's picker and the Debug library are opened
- **THEN** the picker offers the existing named layouts in library order with no extra default layout

#### Scenario: Stable compact profile control
- **WHEN** selected layouts have different name lengths or several are selected
- **THEN** the compact picker remains aligned, exposes the checked options and constrains its popup to the viewport

#### Scenario: Switch input modality
- **WHEN** the person browses the multi-select and switch with a pointer or keyboard
- **THEN** both work and keyboard focus is visible without adding a persistent pointer focus ring

#### Scenario: Selected preset was deleted
- **WHEN** a selected layout is deleted in Debug
- **THEN** it silently disappears from every selection; other layout IDs remain and the last deletion leaves Overlay Off and disabled
- **AND** before a new layout may be selected or a later operation admitted, app-local enablement for an emptied saved selection is Off; an earlier admitted snapshot is unchanged

#### Scenario: Recreate before the next refresh
- **GIVEN** working and named selections reference a layout that is deleted while the app is not open in Apps
- **WHEN** a layout using the same name or internal ID is recreated, including a deleted built-in restored by Debug Reset, before the next read
- **THEN** neither selection resolves the replacement without an explicit new selection
- **AND** if the last working layout was removed, saved Overlay remains Off through reload and the next admission; previously admitted snapshots are unchanged

#### Scenario: Debug unavailable
- **WHEN** Debug is unavailable or unsupported for the active Run platform
- **THEN** the lower Debug tab and group are absent without hiding independent run warnings

#### Scenario: App stopped or another workflow tab selected
- **WHEN** an app with supported Debug stops or the workflow changes between Run, Publish and Build
- **THEN** its lower Debug settings remain available subject to the same run locks and applicability rules

#### Scenario: Uncluttered header
- **WHEN** the app's Debug section is shown
- **THEN** the Presets picker and Overlay switch have accessible names and no second preset menu is added to the Settings header

#### Scenario: Widget headings
- **WHEN** widgets are shown on the app page, Debug page or hosted overlay
- **THEN** widget titles do not repeat source-group subtitles, and the Debug library retains source grouping

#### Scenario: Change profile while running
- **WHEN** an authorized session accepts a live Debug change
- **THEN** only that run changes, the saved layout and overlay values remain separate, and Stop discards the override

#### Scenario: Another app is running
- **WHEN** the person selects an app other than the running app
- **THEN** the picker shows the selected app's saved choices and does not display or edit the other app's live state

### Requirement: A shortcut toggles the debug overlay in any hosted app

The host SHALL match the configured debug shortcut in every app that has a debug preset, regardless of the app's input methods, SHALL NOT pass that combination to the page, and SHALL toggle the overlay. The overlay SHALL start hidden.

#### Scenario: Hand-only app
- **WHEN** an app without Keyboard input runs with a debug preset and the shortcut is pressed
- **THEN** the overlay appears, and pressing it again hides it

#### Scenario: Keys do not reach the app
- **WHEN** the shortcut is pressed in an app that listens for the same keys
- **THEN** the app receives no key event for that combination

#### Scenario: App without debug
- **WHEN** an app's debug preset is None
- **THEN** the shortcut is not intercepted and no overlay code is loaded

#### Scenario: Invalid shortcut
- **WHEN** a person records Escape or a key without Ctrl or Alt that is not a function key
- **THEN** the setting is rejected with a reason and the previous shortcut stays

### Requirement: The overlay shows the app's preset as a read-only docked sheet

The overlay SHALL show the cards of the app's resolved preset in board order, docked at the preset's position with its opacity and size. Every row SHALL align to the eye's left, center or right according to horizontal Position without changing card widths. The overlay SHALL NOT intercept pointer or hand input, and SHALL watch debug topics only while visible.

#### Scenario: Same cards as the board
- **WHEN** a preset lists frame then cameras and the overlay is shown
- **THEN** the overlay shows the frame card then the cameras card with live values

#### Scenario: Horizontal alignment of a partially filled row
- **WHEN** a person chooses Left, Center or Right in Position and an overlay row contains fewer blocks than the eye can fit
- **THEN** the occupied row sits at the matching edge or center, including when it holds just one card, and the cards retain their widths and board order

#### Scenario: Input passes through
- **WHEN** the overlay is visible and a hand or pointer acts on a control beneath a card
- **THEN** the app's control responds as if the overlay were hidden

#### Scenario: Hidden overlay costs nothing
- **WHEN** the overlay has never been shown, or is hidden and no other client watches
- **THEN** the card library is not loaded or no debug data is sent

#### Scenario: 3D display
- **WHEN** the overlay is shown while the display is in 3D
- **THEN** both eyes see the sheet at the same screen position, and switching to 2D shows one sheet

### Requirement: Presets carry overlay options

Each preset SHALL store overlay position, background opacity and size. The Debug page SHALL edit them and SHALL show the configured shortcut.

#### Scenario: Position per preset
- **WHEN** one preset is set to bottom and another to left
- **THEN** apps using each preset show the overlay at that preset's position on their next start

#### Scenario: Older preset
- **WHEN** a preset saved without overlay options is used
- **THEN** the overlay uses top, the default opacity and medium size

### Requirement: Packages carry the app's debug preset

A supported hosted package SHALL freeze the admitted enabled layouts and required card library, with a shortcut that works without the panel. A disabled or empty selection SHALL ship no debug config or card library. An online host SHALL not inject local overlay code or app assets into the published page.

#### Scenario: Packaged app with a preset
- **WHEN** an app using Performance is packaged for local hosted execution
- **THEN** its shortcut shows the frozen Performance cards without the panel

#### Scenario: Packaged app set to None
- **WHEN** Debug is Off or has no layouts at Build admission
- **THEN** the package holds no debug files and the shortcut does nothing

### Requirement: The host publishes machine load

The host SHALL publish a machine topic once a second while it is watched, with CPU load, GPU load, memory in use and video memory in use, and their totals, and the used and total space of each volume a fixed drive letter of its own reaches, once per volume. It SHALL NOT sample while unwatched. A value that cannot be measured SHALL be omitted without affecting the others.

#### Scenario: Machine card while an app runs
- **WHEN** the machine card is on a board and an app runs
- **THEN** it shows CPU, GPU, memory and video memory with totals, updated every second

#### Scenario: Not watched
- **WHEN** no client watches the machine topic
- **THEN** the host reads no system counters for it

#### Scenario: A counter is unavailable
- **WHEN** the GPU load counter cannot be read on a machine
- **THEN** the card shows GPU as unavailable, the other three meters keep updating, and the failure is logged once

#### Scenario: Packaged app
- **WHEN** a packaged app runs without the panel and its overlay shows the machine card
- **THEN** the card shows live values

#### Scenario: Local drives
- **WHEN** the machine card is shown while an app runs on a PC with fixed drives C: and D:
- **THEN** under VRAM it shows a C: and a D: meter in letter order, each with its used and total space such as 323.7 GB / 952.4 GB, in neutral grey and without a history trace

#### Scenario: Drives that are not local disks
- **WHEN** a drive letter is a removable, optical or network drive
- **THEN** the card has no row for it

#### Scenario: Each volume once
- **WHEN** P: is a subst alias of D:, or another letter names the same volume as D:
- **THEN** the card lists D: once and has no row for the alias letter

#### Scenario: A drive cannot be read
- **WHEN** a fixed drive cannot be read, such as a locked encrypted drive
- **THEN** the card has no row for it and the other drives keep updating

#### Scenario: The app stops
- **WHEN** the app stops while the card shows drives
- **THEN** the drive rows stay in place with -- until the next sample

### Requirement: The host publishes a system record

The host SHALL publish once per run a record with the screen, window, GPU, CPU and core count, memory, operating system, and the active display and input providers, and SHALL replay it to clients that connect later.

#### Scenario: System card
- **WHEN** the Debug page opens after the app started
- **THEN** the system card shows the machine description and the app's display and input providers

#### Scenario: View changes
- **WHEN** a 3D display switches between 2D and 3D
- **THEN** the system card shows the current view

### Requirement: The SDK publishes renderer counters

The SDK SHALL publish, while watched, the renderer's draw calls and triangles per frame summed over every eye pass, and its geometry, texture and shader program counts and eye size. It SHALL NOT change the app's renderer settings.

#### Scenario: Stereo frame
- **WHEN** an app draws 100 calls per eye in 3D
- **THEN** the renderer card shows 200 draw calls

#### Scenario: App manages counter reset itself
- **WHEN** an app has disabled the renderer's automatic counter reset
- **THEN** the card still shows per-frame calls and triangles and the app's own counters are unchanged

### Requirement: Built-in presets include the performance cards

The built-in presets SHALL be Performance (frame, renderer, session and machine, with its overlay at the bottom at opacity 0.35, which is also the default overlay), Cameras (the camera widget plus a second camera widget in IR mode) and System (the system card at full width, keeping the preset id everything so saved selections remain valid). Presets a person has edited SHALL NOT change.

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults after this change
- **THEN** Performance lists frame, renderer, session and machine, Cameras lists an RGB and an IR camera, and System shows the system card at full width

#### Scenario: Edited preset
- **WHEN** a person edited Performance before this change
- **THEN** its cards stay as edited and the other cards are offered in the library

### Requirement: Native plugins publish debug data

The native plugin interface SHALL let a plugin of any provider role publish a JSON value on one of its declared debug topics and ask whether a topic is watched. The host SHALL scope each plugin topic to its plugin. Plugins built against the earlier interface SHALL keep loading and running unchanged.

#### Scenario: Plugin value reaches a card
- **WHEN** a selected plugin publishes a value on a declared topic while its card is on a board
- **THEN** the card shows the value under the plugin's group

#### Scenario: Older plugin
- **WHEN** a plugin built before this change is loaded
- **THEN** it runs as before and offers no debug topics

#### Scenario: Topic scoping
- **WHEN** a plugin publishes on a local topic name that matches a core topic's name
- **THEN** the value appears only under that plugin's scoped topic and the core topic is unaffected

#### Scenario: Undeclared topic
- **WHEN** a plugin publishes on a topic missing from its manifest
- **THEN** the value is dropped and the mistake is logged once

#### Scenario: Flooding plugin
- **WHEN** a plugin publishes far above the per-topic rate or size limit
- **THEN** excess values are dropped and logged once, and other topics keep updating

### Requirement: Plugin manifests declare debug topics

A plugin manifest SHALL declare its debug topics with title, group, kind and fields. The Debug library SHALL list them without an app running, and a card SHALL state why it is unavailable. A plugin SHALL NOT supply cards, layouts or panel code for them.

#### Scenario: Listed before a run
- **WHEN** an enabled plugin declares a topic and no app is running
- **THEN** the library lists its card under the plugin's title

#### Scenario: Plugin not used by the running app
- **WHEN** a preset holds a plugin's card and the running app does not select that plugin
- **THEN** the card is marked unavailable with that reason

#### Scenario: Invalid declaration
- **WHEN** a manifest declares a topic with an unknown kind
- **THEN** that topic is skipped with a visible plugin warning and the plugin's other features still work

### Requirement: Apps publish their own debug topics

The SDK SHALL offer a documented call for an app to declare and publish topics in the app namespace. Such topics SHALL be drawn by the Debug module's generic cards.

#### Scenario: App counter
- **WHEN** an app declares a metrics topic, publishes a counter and a preset holds its card
- **THEN** the card shows the counter, and the Widgets list lists the card under App without changing while the app runs

#### Scenario: Outside the app namespace
- **WHEN** an app tries to declare a topic outside the app namespace
- **THEN** the call is rejected with an error and nothing is published

### Requirement: Reliable portable overlay controls

The overlay SHALL isolate widgets from application styles, keep every chart within its card, and use portable shared design-system dropdown, number and drag-range primitives. Dropdown choices SHALL render in the DOM, support pointer/keyboard input, Escape and outside dismissal, and release listeners on disposal. Size SHALL scale both widgets and the toolbar. Opacity changes SHALL retain widget instances and support continuous native and emulated pointer dragging.

#### Scenario: Independent placement groups
- **WHEN** a person opens Position on Debug or the running overlay
- **THEN** the choices are vertical Top/Center/Bottom, a separator, and horizontal Left/Center/Right, with independent selection and legacy left/right/fill preferences remaining readable

#### Scenario: Runtime preset selection
- **WHEN** a managed app selects a named preset in its overlay toolbar
- **THEN** only its current run changes through authenticated bounded reads, later selection wins races, and shared defaults, packaged snapshots and unrelated runs are unchanged

#### Scenario: Availability is not visibility
- **WHEN** Debug becomes available during a managed run, including one launched with Debug off
- **THEN** the overlay remains hidden until the configured shortcut is used, without requiring Keyboard input, and disabling availability hides it

#### Scenario: Overlay labels
- **WHEN** the Overlay tab is shown
- **THEN** the labels read Position, Size, Opacity and Shortcut, with canonical saved key codes displayed in readable form

### Requirement: Debug page uses a shared tabbed sidebar

Debug SHALL place Widgets and Overlay in a shared right sidebar with selection indicators, matching panels and keyboard navigation, plus the same Presets icon menu as Hands. The sidebar SHALL fit active content within desktop height, scroll internally when needed and stack below the board on narrow screens. Capitalised lifecycle badges SHALL follow restart, rebuild and update slots; the board SHALL not repeat the page title or status.

#### Scenario: Sidebar tabs
- **WHEN** a person selects a sidebar tab with a pointer or arrow, Home or End key
- **THEN** only its panel is visible, focus and selection agree, and edits still save to the selected preset

#### Scenario: Header lifecycle labels
- **WHEN** Apps, Hands or Debug changes lifecycle state or maintenance labels appear
- **THEN** the capitalised status remains after restart, rebuild and update, and the Debug board shows no repeated title or running-status text

#### Scenario: Remove controls
- **WHEN** a widget appears on the editable board
- **THEN** it has the same accessible icon dimensions, target and hover geometry as other shared icon buttons, aligned near the corner without a tooltip, and removing it updates the preset

#### Scenario: Desktop and narrow layout
- **WHEN** the viewport is wider than 1000px or narrowed to 1000px or less
- **THEN** the sidebar is beside the board on desktop and below it on narrow screens without horizontal overflow

### Requirement: Debug workspace supports app control and adjustable panels

Debug SHALL frame the widget grid, omit idle Library notices and offer centered Play/Stop with exact Start/Stop tooltips for its own background diagnostics. Start SHALL launch only a hidden, input-free diagnostic scene using a managed job, never the Apps selection. The scene SHALL vary real rendered work with bounded resources. Stop SHALL close only that session gracefully. The sidebar SHALL support bounded pointer/keyboard resizing, reset and independent saved width.

#### Scenario: Start and stop
- **WHEN** a person presses Play or Stop on Debug
- **THEN** the dedicated background session starts or stops, pending states disable repeated actions, failures remain visible and widgets receive real host and varied renderer metrics

#### Scenario: Visible Run controls
- **WHEN** Apps, Hands or Debug displays Start/Stop at rest, on hover or disabled
- **THEN** the shared button keeps a visible background and border at rest, retains its dimensions and disabled semantics, and has distinct hover and keyboard-focus styling

#### Scenario: Independent of Apps selection
- **WHEN** no app is selected or an arbitrary app is selected on Apps
- **THEN** Debug starts only its dedicated background app, without a visible app window, user-project creation, devices or settings changes

#### Scenario: Leaving the graph preview
- **WHEN** the person navigates away from Debug, closes it or hides its browser tab
- **THEN** a keepalive stop cancels only the diagnostic session or its pending preparation, without stopping an ordinary app

#### Scenario: Graceful hidden-host Stop
- **WHEN** the dedicated hidden renderer is stopped
- **THEN** its actual window receives graceful close, the host exits normally without waiting for the forced-stop timeout, and ordinary app runs remain untouched

#### Scenario: Varying diagnostic work
- **WHEN** the background scene runs over time
- **THEN** real visible meshes vary submitted draw calls and triangles while geometry, texture and shader resources stay bounded, with no fabricated measurements

#### Scenario: Another app is running
- **WHEN** an ordinary app or conflicting operation owns the host
- **THEN** Debug refuses to replace or stop it and requires it to be stopped explicitly

#### Scenario: Adjustable sidebar
- **WHEN** a person drags the divider, uses arrow keys or double-clicks to reset its width
- **THEN** the sidebar stays within bounds, restores its own saved width on reload and retains the narrow-screen stacking behavior

### Requirement: Debug loads independently of built application components

The self-contained Debug module and its browser assets SHALL load from checked current selected-owner sources without requiring an app, native host or shared service snapshot rebuild. This source-only resolution SHALL preserve owner selection, aliases and containment. Other components SHALL retain their installed-runtime safety checks.

#### Scenario: Unready application components
- **WHEN** the selected Debug plugin is enabled and shared service state is missing, stale, failed, malformed or locked
- **THEN** Debug, its presets and current browser assets remain available without installing or rebuilding anything

#### Scenario: Installed component still requires preparation
- **WHEN** a component using ordinary installed resolution has stale or unsafe service state
- **THEN** it remains blocked rather than falling back to unchecked source or obsolete installed output

### Requirement: Debug pages share a responsive widget grid

The app's Debug card and the dedicated Debug page SHALL arrange widgets with the same responsive grid rules, spacing and selected preset order. The grid SHALL fit the available container width without horizontal overflow, stretch each row's widgets to the tallest card, and fit two columns once each can be 260 px wide. App-page widgets SHALL remain read-only while the Debug page retains its editing controls.

#### Scenario: Wide and narrow containers
- **WHEN** either page has room for multiple widget columns or is narrowed below one normal widget width
- **THEN** both pages use the same number of columns for the same available width, reducing to one fitting column in narrow space

#### Scenario: Preset order
- **WHEN** the selected preset contains Frame, Session, Machine, Renderer and System in that order
- **THEN** both page grids place widgets in that row-major order without app-page remove or drag controls

#### Scenario: Laptop width
- **WHEN** the Debug page is about 1040 px wide with its sidebar beside the board
- **THEN** the board shows two cards side by side

### Requirement: Idle debug widgets omit repetitive run-state notices

Debug widgets SHALL retain stable layouts, dim unknown measurements and show -- for every number they do not have, without inline startup, unavailable or source-warning notices. Source issues SHALL remain available in accessible card metadata. Stopping or disconnecting a run SHALL clear plotted history rather than showing previous-session data.

#### Scenario: Idle widgets
- **WHEN** no app is running and core, app or plugin widgets are shown
- **THEN** their layouts remain, every number reads --, and no repeated no-app-running note or empty note row appears

#### Scenario: Machine card
- **WHEN** the Machine widget is shown with every item
- **THEN** four full-width stacked meters labeled CPU, GPU, RAM and VRAM and its graph remain without the explanatory whole-machine footer

#### Scenario: Actionable source issue
- **WHEN** a widget's plugin is disabled or a running app does not publish its topic
- **THEN** its source issue remains in accessible metadata without adding visible text or changing the widget layout

### Requirement: Curated Widgets categories

The Widgets tab SHALL place Performance first and Capture second, with Cameras and plugins explicitly declaring Capture topics under Capture and other sources afterward. Group headings SHALL use shared section-heading typography and keep the space of a left sidebar list's section headings above and below; palette grips and labels SHALL share a vertical center. Synthetic hand sample widgets SHALL be omitted without rewriting authored presets or removing unrelated source functionality.

#### Scenario: Known diagnostic groups
- **WHEN** the Library is opened
- **THEN** Performance precedes Capture, Cameras appears under Capture and Synthetic samples is not offered

#### Scenario: Space around a group heading
- **WHEN** the Widgets tab shows Capture under Performance
- **THEN** the space above and below the Capture heading equals the space above and below a section heading in the Apps sidebar

### Requirement: Camera preview selection

Camera widgets SHALL retain stable black previews with a mode label, centered neutral No stream and no warning footer. Debug-only gear selectors before Close SHALL persist each instance's actual camera and IR/RGB mode. App cards and overlays SHALL be read-only. Selection SHALL not activate devices, change app inputs or substitute missing streams. Shared labeled device identities SHALL group modes; ambiguous identities SHALL remain distinct.

#### Scenario: Two published cameras
- **WHEN** two cameras publish labeled IR and RGB streams
- **THEN** the widget offers each camera separately, preserves that choice when another source publishes, and shows only the chosen camera and mode

#### Scenario: Missing selected mode
- **WHEN** the selected camera has no frame in the selected mode
- **THEN** the black tile shows centered muted No stream text without substituting another camera or mode or changing its size

#### Scenario: Expired or disconnected stream
- **WHEN** a stream sends no frame for two seconds or the channel disconnects
- **THEN** its previous pixels disappear and the neutral placeholder returns; channel disconnect also clears the old camera inventory

### Requirement: Independent widget instances and snapped widths

The Widgets palette SHALL allow repeated drag or keyboard additions with independent stable IDs, order, removal, configuration and binary width. Legacy string presets SHALL remain readable. Debug-only handles SHALL snap between One block and Two blocks without remounting; read-only Apps and overlays SHALL honor configured instances. Two blocks SHALL span two columns and clamp to one in narrow layouts. Camera SHALL be singular in Capture.

#### Scenario: Repeated camera instances
- **WHEN** a person drags Camera onto the board twice and configures one RGB and one IR
- **THEN** both instances persist independently across reloads and preset duplication, and the app card and overlay display their configured output

#### Scenario: Widen into spare grid space
- **WHEN** a widget is resized from One block to Two blocks
- **THEN** it spans two grid blocks without filling the viewport and saves only the binary width choice, preserving its camera settings, samples and identity

#### Scenario: Resize input and retained state
- **WHEN** a person drags the bottom-right resize handle or presses Enter/Space on it
- **THEN** pointer input snaps or keyboard input toggles the saved binary width without remounting widgets, losing camera settings or discarding chart history; unrelated running snapshots remain independent

#### Scenario: Sparse overlay geometry
- **WHEN** an overlay contains only a few Camera widgets or a widened System widget
- **THEN** viewport dimensions determine its block columns, Cameras do not stretch across the screen and widened System occupies two blocks rather than the entire row

#### Scenario: Cancel resizing
- **WHEN** a person cancels a width drag or presses Escape before releasing
- **THEN** the original width returns and the stored preset revision does not change

#### Scenario: Empty boards
- **WHEN** an enabled preset has no widget instances
- **THEN** the editable Debug board shows Drag widgets here. in the shared centered empty-note style and the app Debug card shows No widgets added.

### Requirement: Debug widgets use consistent readouts and chart geometry

Debug widgets SHALL use stable aligned readouts and chart layouts. Machine SHALL stack four full-width meters with distinct colors matching its history traces; numeric warnings SHALL remain visible. Performance SHALL show labeled, fixed-precision Render, fps and Tracking, fps values over Session-style reading rows. Frame and Machine graphs SHALL align at the bottom. Unconstrained flat sparklines SHALL be centered, and Renderer charts SHALL share equal column widths.

#### Scenario: Frame readouts and graph spacing
- **WHEN** render or tracking fps changes between whole and fractional values
- **THEN** both have matching labels above equal-size one-decimal values in stable columns, average and low FPS retain one decimal, and graphs have balanced padding

#### Scenario: Machine series identity
- **WHEN** Machine data or the theme changes
- **THEN** its four distinct meter colors match the corresponding history traces, while CPU/GPU warning and error values retain severity coloring; normalized history fits its recorded range to the full graph height, without changing samples or absolute meter scales

#### Scenario: Bottom graphs and equal sparklines
- **WHEN** Frame, Machine and Renderer appear in a stretched grid row
- **THEN** Frame and Machine histories share bottom position and height, Renderer sparklines share start and width, and unconstrained constant histories draw at vertical center without changing samples or missing-data gaps

#### Scenario: FPS readings as rows
- **WHEN** the FPS widget shows its average, 1% low, frame time, render time and hand latency
- **THEN** each reading is its own row with its label on the left and its value on the right, and labels and values use the Session widget's row text size

### Requirement: Stable interactive overlay dropdowns

Overlay dropdowns SHALL support real mouse, emulated pointer and keyboard selection without closing on internal focus moves. They SHALL reserve the longest available label, including combined Position labels, before selection changes; initial preset discovery SHALL precede toolbar sizing. Widths SHALL stay stable across choices and refreshes of the same list. Changed toolbar dimensions SHALL update widget placement.

#### Scenario: Mouse chooses an option
- **WHEN** a person presses and releases a real mouse button on a Position, Size or Preset option
- **THEN** the choice is applied before closing the menu and unrelated controls retain their widths

### Requirement: Library widget tiles

Each widget in the Widgets library SHALL be an outlined tile at rest, like the panel's add actions, highlighting on hover and focus, so it reads as something to drag onto the board. The tiles SHALL look and add widgets the same way while an app runs.

#### Scenario: Idle library
- **WHEN** the Debug page shows its Widgets library
- **THEN** every widget appears as an outlined tile with its grip and name

#### Scenario: Running library
- **WHEN** an app runs while the Debug page shows its Widgets library
- **THEN** every widget appears as an outlined tile with its grip and name, and a click, keyboard activation or drag onto the board adds it at once

#### Scenario: Add while an app runs, then save
- **GIVEN** an app runs with its overlay showing Performance
- **WHEN** a person adds Camera from the Widgets library and saves the board into Performance
- **THEN** the board shows Camera at its end, and the running app shows it with Performance's cards without a restart

### Requirement: An operation resolves the selected Debug layouts together

An app's portable runtime intent SHALL carry layout references, not enablement, cards or Debug topic bindings. Admission SHALL read the separate app overlay switch and resolve the selection from one revision of the retained Debug library. Unsupported targets SHALL omit the overlay. An empty selection or Off SHALL NOT resolve a default overlay.

#### Scenario: Several layouts selected
- **WHEN** a supported hosted operation admits an enabled selection with multiple layouts
- **THEN** it uses the selected layouts in deterministic library order, preserving each layout's card order and independent card settings
- **AND** the retained library's overlay options and shortcut are kept, and an edit after admission does not change the snapshot

#### Scenario: Selected layout deleted
- **WHEN** a layout is deleted from the Debug library
- **THEN** it no longer participates in effective selections, without choosing a different layout in its place or changing an already admitted snapshot
- **AND** if none remain, the overlay is off and its switch is disabled

#### Scenario: Composed camera widgets preserve inherited choices
- **WHEN** two selected layouts use legacy camera widgets with different layout-level camera settings
- **THEN** each composed widget retains its own inherited setting, and an explicit widget setting still wins

#### Scenario: Browser and Headset
- **WHEN** a Browser or Headset operation is admitted
- **THEN** it does not load or ship native overlay configuration or assets

### Requirement: An enabled Debug overlay has a shared 64-card limit

Managed launch, authorized live update and hosted delivery SHALL enforce the same maximum of 64 card instances across the enabled, resolved layouts. An over-limit request SHALL refuse the entire overlay change, launch or applicable delivery, report the count and limit with correction guidance, and preserve the saved selection without truncation or implicit disablement.

#### Scenario: Exactly 64 cards
- **WHEN** two otherwise valid selected layouts contain 32 cards each and Debug is enabled
- **THEN** all 64 cards can be used in managed Run, a live overlay update or applicable hosted delivery, with no merging of repeated topics

#### Scenario: Over limit at launch or delivery
- **WHEN** enabled selected layouts contain more than 64 cards in aggregate
- **THEN** managed Run and applicable hosted delivery refuse before launch, staging or output replacement and report the count, the limit and how to correct it
- **AND** the app's saved layout selection and named presets stay unchanged

#### Scenario: Over limit during a run
- **WHEN** an authorized live edit would exceed the aggregate limit
- **THEN** the edit is refused and the last valid run overlay and visibility, runtime revision and saved choices stay unchanged

#### Scenario: Explicit correction
- **WHEN** the person chooses fewer layouts, removes enough cards in the library, or explicitly turns Debug off
- **THEN** the next attempt can use the corrected selection or proceed with Debug Off without erasing the selection; live corrections affect only that run

### Requirement: Debug layout identities are not reused

Debug layout identities SHALL survive rename, reorder and overwrite of an existing layout. Deleting a layout SHALL permanently retire its identity across supported library operations. Creating or recreating a layout, including an absent built-in through Reset, SHALL use a new identity and SHALL NOT reactivate a missing reference in either portable Run store.

#### Scenario: Delete and add a same-name layout
- **WHEN** a selected layout is deleted, then another layout is added with the same name and different cards
- **THEN** the new record has a different identity, an untouched app working copy and named Run preset do not resolve it, and an already admitted operation still has the old snapshot

#### Scenario: Reset existing and deleted built-ins
- **WHEN** a built-in was deleted and the library is reset
- **THEN** the restored template has a new identity, retained built-ins keep theirs, and a reference to the deleted identity still resolves to nothing after reload

#### Scenario: Stale or forged document reintroduces an identity
- **WHEN** a client attempts to reintroduce a deleted ID through a library write
- **THEN** the store refuses without replacing the committed library or returning that ID to use

### Requirement: Overlay toolbar under a mouse that spans the panel

On a 3D display whose mouse spans the whole panel, the overlay toolbar SHALL take mouse input where both eyes show it, and the cursor SHALL be drawn above the toolbar in both eyes at screen depth while the mouse is over it. Each eye SHALL show the toolbar's current state, including open lists, values, hover and focus.

#### Scenario: Click where both eyes show a control
- **GIVEN** the overlay is shown in 3D on a display whose mouse spans the panel
- **WHEN** a person clicks where both eyes show the Size control
- **THEN** its list opens at the same place in both eyes and a chosen size applies

#### Scenario: Cursor over the toolbar
- **GIVEN** the overlay is shown in 3D on a display whose mouse spans the panel
- **WHEN** the mouse moves onto the toolbar
- **THEN** the cursor is drawn above the toolbar at the mouse's place in each eye, and the scene cursor returns once the mouse leaves the toolbar

### Requirement: Cursor above the overlay's widgets

While the overlay is shown, where a widget card, the toolbar or an open toolbar list covers the app's drawn cursor, the cursor SHALL be drawn above the overlay at the mouse's place in each eye, at screen depth, in 2D and 3D, and the scene cursor SHALL hide there. Widgets SHALL keep passing pointer input through to the app.

#### Scenario: Cursor over a widget card
- **GIVEN** the overlay is shown in 2D with a drawn cursor style, in side-by-side 3D, or in 3D on a display whose mouse spans the panel
- **WHEN** the mouse moves onto a widget card, or its arrow comes to lie over one
- **THEN** the cursor is drawn above the card at the mouse's place in each eye, and the scene draws the cursor again once it leaves the cards

#### Scenario: Click over a widget card
- **GIVEN** the overlay is shown and the cursor is drawn above a widget card
- **WHEN** a person clicks there
- **THEN** the app receives the click as if the overlay were hidden

#### Scenario: Resting cursor
- **GIVEN** the cursor is drawn above a widget card
- **WHEN** the scene cursor hides, for example after the mouse rests
- **THEN** the cursor above the card hides too

### Requirement: Overlay grows with the output's height

The overlay's toolbar and widgets SHALL draw at their Size choice times the output's height in window pixels over 1080, and at least at their Size choice, in 2D and in each 3D eye, so a 4K output shows the overlay at twice its 1080p size with the same cards per row. The toolbar SHALL keep taking the mouse, and the cursor SHALL keep being drawn above the overlay, at every size.

#### Scenario: 4K output
- **GIVEN** an app runs on an output 2160 pixels high with the overlay at Medium
- **WHEN** the overlay is shown
- **THEN** its toolbar and widget cards are twice the size they are on a 1080-pixel output, and the same cards share each row

#### Scenario: Size on a 4K output
- **GIVEN** the overlay is shown on an output 2160 pixels high
- **WHEN** a person chooses Large in its toolbar
- **THEN** the toolbar is 2.5 times its Medium size on a 1080-pixel output

#### Scenario: Woven 4K display
- **GIVEN** the overlay is shown in 3D on a 4K display whose mouse spans the panel
- **WHEN** a person clicks where both eyes show Size and chooses Small, then moves the mouse over a widget card
- **THEN** the choice applies in both eyes, and the cursor is drawn above the card at the mouse's place in each eye

#### Scenario: Lower output
- **GIVEN** an app runs in a window lower than 1080 pixels
- **WHEN** the overlay is shown
- **THEN** it draws at its 1080-pixel size

### Requirement: The app's Preset list offers the run's presets

The running overlay's Preset list SHALL offer only the presets the run shows: those checked under Debug, Presets when the run started, or those the panel chose for the run while it runs. It SHALL NOT offer the rest of the library, and reading a preset it does not offer SHALL be refused.

#### Scenario: Only Performance checked
- **GIVEN** an app's Debug Presets have only Performance checked
- **WHEN** the app runs and the person opens the overlay's Preset list
- **THEN** it offers Performance and not Cameras or System

#### Scenario: Live choice for the run
- **GIVEN** an app runs with Performance
- **WHEN** the panel chooses Cameras for that run
- **THEN** the Preset list offers Cameras, and Performance can no longer be read

### Requirement: Overlay changes fade

Showing or hiding the overlay with the shortcut SHALL fade it in or out, and choosing another preset in the app SHALL fade the old cards out and the new ones in under the same toolbar, which keeps its Position, Size and Opacity. The fades SHALL change opacity only and take about a fifth of a second. With reduced motion each change SHALL be immediate.

#### Scenario: Shortcut
- **WHEN** the person presses the shortcut to show the overlay, then again to hide it
- **THEN** the overlay and its cards fade in, then the overlay fades out and is removed

#### Scenario: Switch presets in the app
- **WHEN** the person chooses another preset in the overlay's toolbar
- **THEN** the current cards fade out and the chosen preset's cards fade in, while the toolbar stays in place with its Opacity

#### Scenario: Reduced motion
- **GIVEN** the system asks for reduced motion
- **WHEN** the person shows, switches or hides the overlay
- **THEN** each change happens at once without a fade

### Requirement: Overlay Opacity covers the toolbar and keeps text readable

The overlay's Opacity SHALL set the background and outline of the toolbar and the widget cards, and a Camera widget's image area with no stream, while the toolbar's dropdowns and number field keep their solid background. Below 50 percent the overlay's text and label colors SHALL move toward white as Opacity falls, reaching white and fully shown at 0, so text stays readable over the scene. Values colored by their state, such as a good, warning or bad frame rate, SHALL keep their color.

#### Scenario: Toolbar follows Opacity
- **WHEN** a person sets the running overlay's Opacity to 32 percent
- **THEN** the toolbar's background, the cards' background and a Camera widget's empty image area are as translucent as that, and the toolbar's dropdowns and number field stay solid

#### Scenario: Opacity 0
- **WHEN** a person sets the running overlay's Opacity to 0
- **THEN** every card title, label, value and toolbar label is white, including a Camera widget's stream labels and no-stream note, and no widget text is dimmed, even in a widget still waiting for readings

#### Scenario: Opacity at or above half
- **WHEN** the running overlay's Opacity is 50 percent or more
- **THEN** labels keep their grey and values their light text color

### Requirement: The overlay toolbar sits at the shared Bar position

The Debug page's Overlay tab SHALL offer Bar position, Top or Bottom, as one shared overlay option that every app's preset uses. The running overlay SHALL draw its toolbar 8 px inside that edge of the app's output, in 2D and in each 3D eye. Overlay options saved without Bar position SHALL read as Top, and packages SHALL keep the Bar position they were built with.

#### Scenario: Bottom for every app
- **WHEN** Bar position is set to Bottom on the Debug page and apps showing Performance, Cameras, or Cameras and Everything start
- **THEN** each app's overlay toolbar ends 8 px above the bottom edge of its output

#### Scenario: Cards and lists beside a bottom toolbar
- **WHEN** the toolbar is at the bottom and the cards are placed at the bottom
- **THEN** the cards end 16 px above the toolbar, and the toolbar's lists open upward inside the output

#### Scenario: Cards on the other edge
- **WHEN** the toolbar is at the bottom and the cards are placed at the top
- **THEN** the cards start 8 px below the top edge of the output

#### Scenario: 3D and woven displays
- **WHEN** an app with Bar position Bottom shows the overlay in 3D, with or without a mouse that spans the panel
- **THEN** both eyes show the toolbar at their bottom edge

#### Scenario: Options saved before Bar position
- **WHEN** an app uses shared overlay options saved before Bar position existed
- **THEN** the Debug page shows Top and the toolbar sits at the top edge

#### Scenario: An edge that is not Top or Bottom
- **WHEN** a preset document or a package's debug config gives the toolbar an edge other than top or bottom
- **THEN** it is refused as invalid

### Requirement: Overlay options reach a running app at once

While a managed app runs, a change to the shared Overlay options (Position, Bar position, Size, Opacity) SHALL reach it without a restart, and a shown overlay SHALL redraw in place with the same cards. A panel change SHALL replace the in-app toolbar's choice only for the options it changed. Packages SHALL keep the options they were built with.

#### Scenario: Bar position changed while the overlay shows
- **WHEN** an app runs with its overlay shown and Bar position is set to Bottom on the Debug page
- **THEN** the app's toolbar moves to the bottom edge without a restart and the overlay keeps its cards

#### Scenario: Toolbar choices the panel did not change
- **WHEN** a person picks Large in the running overlay's toolbar and then changes Opacity on the Debug page
- **THEN** the overlay takes the new Opacity and stays Large

### Requirement: A new overlay shortcut reaches a running app at once

While a managed app runs, a new overlay shortcut SHALL show and hide the overlay from then on, and the previous one SHALL no longer do so. The panel SHALL send a new shortcut to the running host only when the host reports that it takes one; a host that does not SHALL keep its shortcut until its next start.

#### Scenario: New shortcut
- **WHEN** an app runs and the shortcut is changed from Ctrl+D to Ctrl+G
- **THEN** Ctrl+G shows and hides the overlay and Ctrl+D no longer does

#### Scenario: Host that does not take a shortcut while running
- **WHEN** the running host's status does not report its shortcut and the shortcut is changed
- **THEN** the panel sends the host nothing and the host keeps its shortcut until its next start

### Requirement: The Runtime card's Debug tab opens the Overlay settings

The Runtime card's Debug tab SHALL show a gear, in the same place and style as the Hands tab's, that opens a dialog built like the Hands dialog. The dialog SHALL hold only the Overlay settings: Position, Bar position, Size, Opacity and Shortcut. It SHALL NOT show widgets or presets. Its changes SHALL save as the Debug page's Overlay tab saves them and SHALL reach a running app at once.

#### Scenario: Dialog opened
- **WHEN** a person selects the Debug tab and clicks its gear
- **THEN** a Debug dialog titled Overlay shows Position, Bar position, Size, Opacity and Shortcut, and no widget or preset

#### Scenario: Change made in the dialog while the app runs
- **WHEN** the app runs with its overlay shown and Bar position is set to Bottom in the dialog
- **THEN** the app's toolbar moves to the bottom edge without a restart

### Requirement: The Session card shows what the inputs report they use

When a selected input's plugin setting declares `inUse` with a pattern of fixed text around one group of fixed choices, the panel SHALL pass the host each status line it matches with the text it shows. The host SHALL publish the last matching line's text as a session field under the setting's label, comparing strings only, and the Session card SHALL show that field.

#### Scenario: Hand model engine stays on the Session card
- **WHEN** the tracker's Hand model engine setting declares `^Hand models run on (CUDA|TensorRT|TensorRT \(partly\))$` with the text `{1}` and reports Hand models run on CUDA
- **THEN** the Session card shows Hand model engine CUDA and the FPS card has no hand model engine row
#### Scenario: Pattern whose lines cannot be listed
- **GIVEN** a setting's `inUse` pattern matches a version number
- **WHEN** an app runs with that input
- **THEN** the panel passes no lines for it and the overlay shows no row, while the Hands section still shows its chip
#### Scenario: Packaged app
- **WHEN** a desktop package is built with that input selected
- **THEN** its host config carries the same lines for the selected inputs only

### Requirement: The Session card shows the fields an app reports it uses

The Session card SHALL show the fields an app publishes on its `app.in-use` topic as rows after its own rows, including the hand model engine, under their declared labels and values. It SHALL show no such rows while no app publishes it. The FPS card SHALL show no in-use rows.

#### Scenario: Scene detail is visible on the Session card
- **GIVEN** an app publishes `app.in-use` declaring a Scene detail field
- **WHEN** the app reports Scene detail Low
- **THEN** the overlay's Session card shows Scene detail Low after its own rows

#### Scenario: No app publishes the topic
- **WHEN** no app has published `app.in-use`
- **THEN** the Session card shows no in-use rows

#### Scenario: App stops
- **WHEN** the app stops publishing `app.in-use`
- **THEN** its rows keep their labels and show --

#### Scenario: Pattern whose lines cannot be listed
- **GIVEN** a setting's `inUse` pattern matches a version number
- **WHEN** an app runs with that input
- **THEN** the panel passes no lines for it and the overlay shows no row, while the Hands section still shows its chip

#### Scenario: Packaged app
- **WHEN** a desktop package is built with that input selected
- **THEN** its host config carries the same lines for the selected inputs only

### Requirement: The FPS card shows Hand to display and Hand drops

The FPS card SHALL show Hand to display and then Hand drops after Hand latency. Hand to display SHALL be the median over the last second from a tracked hand's camera frame arrival to the display refresh that shows it. Hand drops SHALL count, over the last minute, the times a tracked hand went missing from the tracker's results and came back within the page's hold.

#### Scenario: Measured run
- **WHEN** an app with hands runs on a host that measures its display delay
- **THEN** the card shows Hand to display in ms, green at 60 ms or less and red at 100 ms or more, and Hand drops as a count

#### Scenario: Hand to display adds the wait for a page frame
- **WHEN** a hand result reaches the page 32 ms after its camera frame and a page frame samples it 10 ms later
- **THEN** that sample counts as 42 ms plus the page's share and the host's measured delay

#### Scenario: Host gives no delay
- **WHEN** the host gives no measured display delay
- **THEN** Hand to display shows --

#### Scenario: A hand returns within the hold
- **WHEN** a tracked hand is missing from three tracker results and returns 144 ms after it was last seen
- **THEN** Hand drops counts one more for the next minute

### Requirement: Widgets choose which items their cards show

Each Widgets row SHALL offer, at its right on hover or focus, a gear that opens a dialog of shared components with a checkbox per item of that widget's card. An unticked item SHALL be left out of every card of that widget in the preset. The choice SHALL be a board edit saved with the preset by Save preset and kept by duplication. Every item SHALL be shown by default, also in presets saved before.

#### Scenario: Hide Machine's history graph
- **WHEN** a person opens the Machine row's gear and unticks History graph
- **THEN** the Machine cards on the board show their meters without the bottom graph at once

#### Scenario: Hide FPS rows
- **WHEN** a person unticks Page rate limit and Hand drops for FPS
- **THEN** the FPS cards keep their other readings and leave out those two rows

#### Scenario: Saved with the template
- **WHEN** a person changes items while a saved preset is active and then saves the preset
- **THEN** the preset keeps the choice, and choosing it again in this or another browser shows the same items

#### Scenario: Older presets
- **WHEN** a preset saved before item choices existed is shown
- **THEN** every card shows all of its items

#### Scenario: Camera has no items
- **WHEN** the Widgets list shows Camera
- **THEN** its row offers no gear

### Requirement: Apps show the items their presets choose

The app page and console Debug cards, the in-app overlay and packages SHALL leave out the items each card's preset hides. When several presets show together, each card SHALL keep its own preset's choice.

#### Scenario: Overlay leaves out hidden items
- **WHEN** an app's preset hides Machine's history graph and the overlay is shown
- **THEN** the overlay's Machine card shows no history graph

#### Scenario: Two presets together
- **WHEN** an app shows two presets that both hold Machine and only one hides its history graph
- **THEN** one Machine card shows the graph and the other does not

### Requirement: Saved presets reach a running app at once

While a managed app runs with its overlay on, a Debug library save that changes the cards of the presets the run shows SHALL reach the run without a restart, as the next run would show them. A save that leaves those cards as they are SHALL NOT replace the run's overlay. A run started with the overlay off SHALL stay off, and a save that would take the run past 64 cards SHALL leave its overlay as it was.

#### Scenario: Save preset while the app runs
- **GIVEN** an app runs with its overlay showing Performance
- **WHEN** a person removes Renderer on the Debug board and saves the board into Performance
- **THEN** the app's overlay shows Performance without Renderer within a second, with no restart

#### Scenario: Saves that leave the shown cards alone
- **GIVEN** an app runs with its overlay showing Performance
- **WHEN** a person saves Cameras, edits the board without saving it as a preset, or changes only the Overlay options
- **THEN** the app's overlay keeps its cards mounted

#### Scenario: Overlay off at launch
- **GIVEN** an app started with its overlay off
- **WHEN** a person saves a preset
- **THEN** the app shows no overlay

#### Scenario: Past the card limit
- **GIVEN** an app runs showing two presets with 64 cards between them
- **WHEN** a person saves one of them with one more card
- **THEN** the app keeps the overlay it shows and the panel log says why

### Requirement: The Session card identifies the running build

The Session card SHALL show **Build version** below Uptime as a normal read-only item. The host SHALL report the running app's validated launch version on `core.session`: the package's frozen version for a hosted package or the selected Build platform version for a managed Run. An absent version SHALL show `--`, and the existing Session item visibility choice SHALL apply to this row.

#### Scenario: An installed package runs
- **GIVEN** a hosted package was built as 0.1.7
- **WHEN** its Debug overlay shows Session
- **THEN** Build version reads 0.1.7 even if the package opens a page published with a different version

#### Scenario: An app runs from the panel
- **GIVEN** the selected Build platform supplies version 0.1.6 for this run
- **WHEN** the overlay shows Session
- **THEN** Build version reads 0.1.6

#### Scenario: No launch version
- **WHEN** Session receives no version from a host that declares the item
- **THEN** Build version reads `--`

#### Scenario: Preset hides the version
- **WHEN** a preset hides the Build version item on Session
- **THEN** the overlay omits only that row from that card

### Requirement: Focused diagnostic checks in Debug
Debug SHALL offer Overlay and Tests modes, listing Overlay first and opening on Overlay when none was chosen. Tests SHALL provide a searchable Cases list with folding groups, a Run card with platform then app selection, plain prerequisites, independent step selection and header Start and Stop controls worded as in Apps. A running check SHALL show its instruction and large observation controls until it ends, without a live log, in a dialog that hides the page between the header and status bar.

#### Scenario: Built browser app under test
- **WHEN** a Debug Test opens a built app on Browser
- **THEN** the owning launch prepares its build and the opened document serves that prepared entry without starting a second build
- **AND** an unrelated preview still observes the normal build and capture controls

#### Scenario: Narrow test catalog
- **WHEN** a person opens Tests in a 390px-wide window
- **THEN** the catalog stacks above setup and the selectable parts without requiring horizontal scrolling
- **AND** the detail cards use 12px padding, the catalog uses 12px at its sides and bottom with its heading row on its top edge, and the scrolling catalog list is at most 138px tall

#### Scenario: A wearer observation
- **WHEN** a running part needs an answer
- **THEN** the dialog's title names the active part, with the test's step count, such as Step 2 of 3, directly below it at the title's left and Running at the right, on the edge of the step rows' pills, and an actionable question below them while the state remains Running

#### Scenario: The substeps of a step
- **WHEN** the running step gives the person more than one question or instruction to act on
- **THEN** a row of small dots above its instruction shows each of them as done, current or still to come, and a screen reader reads it as Part 2 of 4
- **AND** the row's length is fixed when the step starts, or before its first substep when the step learns it then, and the row never grows or moves back, fills a substep the run skips and keeps one dot for a question asked again

#### Scenario: No dots for one substep or preparation
- **WHEN** the running step has a single question or instruction, or the test has not reached its first step
- **THEN** no dots show, and the window names the first step: preparation is done under Prerequisites before Play, so the window shows no preparation checklist

#### Scenario: A relaunch question keeps the dots
- **WHEN** a running step asks whether to relaunch the step or save the failure
- **THEN** the dots stay as they were, and after a relaunch only the dots of the substeps it runs again turn back to still to come

#### Scenario: A long title beside the header buttons
- **WHEN** a step with a long title, such as the longest of every test, Foveation 0, then 1 · Anti-aliasing On, layer without depth, runs in a wide or narrow window
- **THEN** no buttons sit beside the title: it uses the header's full width, because the dialog holds only the answers, Other and Record below the instruction, and Stop and Next step sit in the page header's run control

#### Scenario: Stop and Next step in the page header
- **WHEN** a test runs, in any state, Blocked before its first step included, on any platform
- **THEN** the page header's run control shows Stop, then Next step, then the camera and Running, each visible and pressable above the hidden page and reached by keyboard
- **AND** Stop ends the test, and Next step, with the tooltip Next step, ends the wait or measurement the step is in; it is enabled only while the step can move on and no question is open, and otherwise disabled in its place
- **AND** between tests the run control shows Start with Next step disabled in its place

#### Scenario: Incompatible platform
- **WHEN** the selected test cannot start because something the person must do or have is missing
- **THEN** a warning notice explains it and Start cannot start the test, with the same short reason as its tooltip
- **AND** a notice about the app, such as Select UI Kit for the embedded package check., sits in Run right below the App dropdown, or below Installed Windows app for the installed package test, and never in Prerequisites
- **AND** choosing the right app removes the notice, and a Prerequisites block that held only that notice disappears

#### Scenario: Debug opens with nothing chosen
- **WHEN** a person opens Debug with no mode remembered for the browser tab, no `#test` link and no running test
- **THEN** the workspace dropdown shows Overlay, and its list shows Overlay then Tests
- **AND** the dropdown is the compact select the Screenshots filter uses, centred with the header's run control

#### Scenario: Cases header
- **WHEN** a person opens Tests at any width, with search closed or open
- **THEN** the catalog's header reads Cases with its count and has the Apps sidebar header's height, top edge and full-width line
- **AND** opening search moves neither the header nor the list, and a search with no match reads No matching cases.

#### Scenario: Run card
- **WHEN** a person opens Tests
- **THEN** the first card is titled Run in the header Prerequisites uses, and holds Platform, with nothing beside its platform tabs, then App, or Installed Windows app for the installed package test, then any notice about that choice
- **AND** Prerequisites holds only what must be installed, built, connected or ready

#### Scenario: Fold a test group
- **WHEN** a person clicks a group header, or presses Enter or Space on it
- **THEN** its tests fold or unfold, the selected test stays selected, and the fold is remembered after a reload
- **AND** the header's chevron lines up with the step counts at the right of the rows

#### Scenario: Platform follows the selected test
- **WHEN** a person selects a test that runs on one platform
- **THEN** that platform is selected and every Platform button is disabled, with the selection still shown
- **AND** selecting a cross-platform test enables only its platforms and restores the person's last choice among them

#### Scenario: Run control wording
- **WHEN** a person points at the Tests run button
- **THEN** its tooltip and name read Start, or Stop while a test runs, and a blocked Start shows the reason as its tooltip

#### Scenario: Header between runs
- **WHEN** a test stops, fails or completes
- **THEN** the header reads Ready, the outcome shows in Results, and no Pause appeared while the test ran
- **AND** the test's dialog had opened below the header, hiding the page between the header and the status bar while both stayed usable

#### Scenario: Move the test dialog
- **WHEN** a person drags the running test's dialog by its header band or its handle and the next step or question appears
- **THEN** the dialog stays where it was dropped, the header's Stop, Next step and capture stay visible and usable, and the dialog's answers stay reachable by keyboard
- **AND** a smaller window moves the dialog back between the header and the status bar or open drawer, while a confirmation such as deleting a result still dims the page

#### Scenario: App icons in the App list
- **WHEN** a person opens the Tests App dropdown
- **THEN** each app shows the icon it shows in Apps, and an app whose icon cannot load shows the shared fallback icon

#### Scenario: The test dialog shows it can be moved
- **WHEN** a test is running
- **THEN** its dialog has the Debug widgets' six-dot handle centred on its top edge, on a header band, darker than the body, that holds the test's name, its title and the step count with Running
- **AND** a drag that starts on the band or the handle never selects text, the question's text can still be selected, and the handle's arrow keys move the dialog

#### Scenario: The page waits behind a running test
- **WHEN** a test is running
- **THEN** the page between the header and the status bar is hidden by an opaque layer in the page's own surface color, so nothing of it shows through in the light or dark theme or wherever the dialog is dragged, and takes no clicks, its drawn scrollbars included, while the header's Stop, capture and status and the status bar stay undimmed and usable
- **AND** the layer goes and the page takes clicks again when the test ends

#### Scenario: The test dialog stays above the page's scrollbars
- **WHEN** the running test's dialog overlaps the Cases list's drawn scrollbar
- **THEN** the dialog, not the scrollbar, is drawn wherever they overlap

#### Scenario: The headset's state in Prerequisites
- **WHEN** a person selects a test that needs a Quest connected over USB
- **THEN** Prerequisites shows the Quest's connection as Apps does, and while it reads Disconnected over the cable pressing it refreshes the USB connection
- **AND** Play waits for a Quest as the Apps page's Play does, with the Quest's reason as its tooltip

#### Scenario: A photo while a test runs
- **WHEN** a running test has opened its app and asks a question
- **THEN** the header camera takes a photo of that app as in a normal run, and Recordings opened from the status bar shows it without a reload
- **AND** Copy image in its viewer puts the photo on the clipboard while the test keeps the same question
- **AND** until the test has opened its app, the camera stays disabled

#### Scenario: A drawer beside a running test
- **WHEN** a person opens Recordings, Jobs or Logs from the status bar while a test runs
- **THEN** the drawer, its drawn scrollbars included, is undimmed and usable, and the dialog and its opaque layer end above the drawer's top edge, clear of its controls in a small window too
- **AND** closing the drawer returns the dialog to its place, still asking the same question

#### Scenario: Escape beside a running test
- **WHEN** a person presses Escape with a photo viewer or a drawer open beside a running test
- **THEN** Escape closes the photo viewer first, then the drawer, and never stops, answers or hides the test

#### Scenario: A photo outlives the test's copy
- **WHEN** a test that took a photo of its app ends and removes its copy of the app
- **THEN** the photo stays in Recordings

### Requirement: Local diagnostic history and exact report references
Results SHALL present finalized runs by test with Jobs outcome colours and show one JSON report followed by the run's ZIP. The report SHALL retain each accepted question and answer with private PC details removed. Each run SHALL keep its files in one folder named for its test and run, and offer one ZIP of its shareable files as its only file row. Raw private captures SHALL stay local and the Logs drawer SHALL show events only. Finished runs SHALL be deletable after confirmation.

#### Scenario: Resolve evidence
- **WHEN** an authorized reader resolves an exact reference or a matching finalized run newer than its baseline
- **THEN** it reads only the identified sanitized report and never substitutes another run or a raw capture

#### Scenario: Outcome colours
- **WHEN** a run completed, failed, was interrupted, was stopped or is missing an observation
- **THEN** its edge and pill use the Jobs ok, err, err, neutral or warn colour with the words done, failed, interrupted, stopped or incomplete

#### Scenario: Open a finalized result
- **WHEN** a person expands a saved run
- **THEN** they can read its JSON report with its observations and copy its text
- **AND** the only file row is a ZIP named for the check and run date and time, with Copy file and Show in Explorer

#### Scenario: Copy one saved file
- **WHEN** a person chooses Copy file beside a finalized run's ZIP, or the Copy button left of Delete on its closed row, from the Windows panel computer
- **THEN** the panel resolves only that run's file by artifact ID and places the actual file on the Windows clipboard without changing the report text copy action
- **AND** if the request is remote or the write fails, the panel explains why, offers a download of the selected file and does not report clipboard success

#### Scenario: Share the complete run package
- **WHEN** a person copies or downloads a ZIP for a finalized run, including a run made before ZIP sharing
- **THEN** the archive contains its report, all saved check logs including earlier attempts, shareable observations and numeric hand timeline exports from that run, without including the ZIP itself
- **AND** each member has the same shareable bytes as the saved file it copies

#### Scenario: A run without a ZIP
- **WHEN** a saved run has no ZIP
- **THEN** its report lists its shareable files one by one, each with Copy file and Show in Explorer
- **AND** the Copy button on its closed row is disabled and says there is no ZIP for this run

#### Scenario: Keep private material local
- **WHEN** a check log is written or a saved artifact is prepared for sharing
- **THEN** private PC details, legacy private notes, private process transcripts and raw camera recordings do not enter the share
- **AND** the original files from older runs remain unchanged

#### Scenario: Delete a run
- **WHEN** a person confirms Delete on a finished run
- **THEN** that run's report, ZIP and local files are removed together, the Results count drops by one, and no other run changes
- **AND** cancelling the confirmation keeps the run, and a running run cannot be deleted

#### Scenario: One folder per run
- **WHEN** a run is finalized
- **THEN** its report.json, logs and other files are in `.xrbuild/diagnostics/<test id>/<run id>/` under the person's folder, with no journal, evidence or copy reservation left there
- **AND** each file's folder button opens that folder, and the run's Debug log names it from `%USERPROFILE%` without the user name

#### Scenario: Recover an interrupted run
- **WHEN** the panel starts after a run was interrupted
- **THEN** the run is finalized in its own folder from the journal and evidence it kept there while active

#### Scenario: Move earlier runs once
- **WHEN** the panel starts and the app's earlier diagnostics folder still holds runs
- **THEN** each run's files move into its one folder, earlier report references keep resolving, and the emptied earlier folders are removed
- **AND** a file whose name is already taken in the new folder stays where it was, still listed, readable and deleted with its run

#### Scenario: Results while a test runs
- **WHEN** the page reads the test state again and no run was finalized or deleted since the last read
- **THEN** the saved results are not read from disk again
- **AND** a run that finishes or is deleted, from this panel or another, appears or disappears in Results on the next read

#### Scenario: A recorded result did not open
- **WHEN** a check reports a photo or take that was not stored, a Hands lane that drew nothing or a missing hand timeline export
- **THEN** report.json holds that reading with its reason and the run's outcome is incomplete
- **AND** a Hands source that refused, with its reason, is a result and does not make the run incomplete

#### Scenario: A result stored but broken
- **WHEN** a check reports a photo or take it stored, or a hand timeline export the panel made ready, that did not open again
- **THEN** report.json holds that reading with its reason and the run's outcome is failed, with a reason naming what did not open, such as `Hands take did not open again.`

#### Scenario: A check finds its own result wrong
- **WHEN** a check ends and names what it found wrong in what it tested, such as a setting that did not take effect or an answer of no to its own question
- **THEN** the run's outcome is failed and its reason is those findings in a few words each, while a run with a missing result and none wrong stays incomplete

### Requirement: Concise Debug Tests presentation
Debug Tests SHALL show concise, human-readable running and error messages while retaining technical diagnostics in saved evidence. Settings SHALL use a shared name-and-value format.

#### Scenario: Package preparation fails
- **WHEN** package preparation reports a lockfile conflict or an unrecognized error
- **THEN** the dialog shows one short plain sentence and the saved log and report retain the diagnostic without private PC details

#### Scenario: A test question
- **WHEN** a running test asks the person a question
- **THEN** the dialog shows that question in its own short words above its answers, and never a generic line such as Choose what you see in its place
- **AND** every Debug test's question is short enough for the dialog

#### Scenario: A setting changes during a test
- **WHEN** a running test shows a setting change
- **THEN** the dialog shows its name and value without a description of the change operation

#### Scenario: Test rows and prerequisites
- **WHEN** Tests shows a checklist
- **THEN** its rows have the same rhythm as Prerequisites, with dividers that do not cross selected or hovered rows
- **AND** Prerequisites has even row heights and balanced outside spacing without redundant descriptions

#### Scenario: Enter or return to Tests
- **WHEN** Tests opens or is restored
- **THEN** its selected case is fully visible with its group open
- **AND** ordinary state refreshes do not move the list while the person scrolls

#### Scenario: Accepted answers survive navigation
- **WHEN** a person answers a test question and then presses Next or Stop
- **THEN** the finalized JSON includes the accepted question and answer
- **AND** a new run does not write observations.txt, while existing observation files remain available

#### Scenario: Read a saved result
- **WHEN** a person opens a finalized result
- **THEN** one scrollable JSON block with a text-copy action appears before the run's ZIP
- **AND** questions and answers are not repeated in separate step rows

#### Scenario: No results yet
- **WHEN** a test's Results tab has no saved run
- **THEN** its empty note has the card's side padding above it, below it and at its sides

### Requirement: A run without a valid reading reads incomplete
Debug Tests SHALL read a run done only when the readings it took are valid readings of what it tests. A check SHALL be able to end naming each reading it took that is not valid, in a few words; the run then reads incomplete with those as its reason, without duplicates, unless a broken result fails it.

#### Scenario: A check names readings that are not valid
- **WHEN** the Headset stereo photos test ends naming `Cable MR: Mono photo.` and `Cable VR (back): No box seen.`
- **THEN** the run's outcome is incomplete and its reason is `Cable MR: Mono photo. Cable VR (back): No box seen.`

#### Scenario: A broken result as well
- **WHEN** the same run also names `Cable VR (at start): One view drawn twice.` as broken
- **THEN** the run's outcome is failed and its reason is that finding alone

#### Scenario: Nothing named
- **WHEN** a check names no reading that is not valid and no broken result, and no reading is missing
- **THEN** the run reads done

### Requirement: Each Debug test step shows its latest result
Each step in a Debug test's Tests list SHALL show, at its right, its own outcome in the newest saved or running result that reached it on the platform and app chosen in Run, whether it is selected or not, in the badge and words Results gives that outcome. A run SHALL save each step's own outcome. The labels SHALL come from the saved results, so they stay after switching tests or reloading, and SHALL go with a deleted result.

#### Scenario: Steps a run reached
- **WHEN** a run of All steps of App launch finished its five steps, steps 3 and 4 failed and step 5 passed
- **THEN** All steps shows Failed, steps 1, 2 and 5 show a green Done and steps 3 and 4 show Failed, with no label on a step it did not reach
- **AND** the labels stay when another step is selected, another test is chosen and chosen again, or the page is reloaded

#### Scenario: A reading no step takes
- **WHEN** a Headset VR and MR run got every answer right but no frame times
- **THEN** All steps shows Incomplete with a reason that starts `Frame times missing`, and each step that did its part shows Done

#### Scenario: A result saved before steps kept their own
- **WHEN** a saved run holds no outcome of its own for its steps
- **THEN** it labels All steps, or the one step it ran alone, and no other step

#### Scenario: A step run again
- **WHEN** a step was run on its own after an All steps run that reached it
- **THEN** that step shows the newer run's outcome

#### Scenario: A running test
- **WHEN** a test is running
- **THEN** All steps or the running step shows Running, and each step it finished shows its own outcome

#### Scenario: Another platform or app
- **WHEN** the platform or app chosen in Run differs from the one a result was taken on
- **THEN** that result labels no step, and the labels show that platform and app's own latest results, or none
- **AND** a result taken with an older XR Build version still labels its steps until a newer run or a deletion replaces it

#### Scenario: A deleted result
- **WHEN** the result behind a step's label is deleted
- **THEN** the step shows the next newest result that reached it, or no label

### Requirement: Substep dots are round

The dots of a running step's substeps SHALL each be a round dot of one size. The current substep SHALL be drawn in the interactive colour, with a thin ring of the same colour around it and a small gap between, done substeps in a quieter grey, and substeps to come in the plain dot colour. The ring SHALL take no space, so no dot moves when the current substep changes.

#### Scenario: The current substep
- **WHEN** a running step shows its substep dots
- **THEN** the current dot is as round and as large as the others, never a wider pill, and done, current and to-come dots each have their own colour
- **AND** a screen reader still reads the row as Part 2 of 4

#### Scenario: The current substep in the headset
- **WHEN** a person reads the test window in the headset
- **THEN** the current dot's ring and its gap stay clear and fit within the space between dots

### Requirement: Debug Test installs are Prerequisites before Play

Everything a Debug Test needs installed SHALL be listed in the page's Prerequisites, one row per item with its state. A missing item SHALL offer its license, when it has one, and Install, or Update when an older version is installed. Each test SHALL list only what it needs. Play SHALL stay disabled, with a short reason, until every item is ready. Nothing SHALL accept a license for the person.

#### Scenario: One item missing
- **WHEN** a person selects the Embedded Headset package test and Headset setup's Packaging library is missing
- **THEN** Prerequisites shows each Headset setup row and the app signing identity, with Packaging library's license checkbox and Install, and the others Ready
- **AND** Play is disabled with the tooltip Install Packaging library first, and Install stays disabled until the license is ticked

#### Scenario: A failed install
- **WHEN** an install started from Prerequisites fails
- **THEN** its row shows one short reason, such as the file that could not be removed without its folder, and Retry, and Play stays disabled

#### Scenario: Every item ready
- **WHEN** every item of the selected test is ready
- **THEN** each row reads Ready and Play starts the test

#### Scenario: Nothing needed
- **WHEN** the chosen test, platform and app need nothing, such as App launch on Browser
- **THEN** the page shows no Prerequisites block, heading included, also while its needs are read for the first time
- **AND** choosing a platform or app that needs something shows the block at once, and a selection chosen again shows its last known rows while they are read again

#### Scenario: A tool already on this PC
- **WHEN** Android platform-tools came with the Android SDK installed through Headset setup
- **THEN** their row reads Ready for every test that needs them

#### Scenario: An older version
- **WHEN** a recorded tool's version differs from the one the test needs
- **THEN** its row reads missing with Needs update and offers Update

#### Scenario: What each test lists
- **WHEN** a person selects a headset test
- **THEN** Prerequisites lists Android platform-tools, and for Headset VR and MR, Headset stereo photos and WebXR Hands recording over cable or Wi-Fi also XR Build Dev on the Quest, with the reason it cannot be checked when no Quest is connected over USB
- **AND** Desktop, Browser and camera tests list no installs

### Requirement: The Debug Test window holds only the test

A running Debug Test's window SHALL show only the test: its first page SHALL be what the person does, with its own steps, questions and progress. It SHALL NOT build, copy, transfer, install or verify a test app, install, update or repair a tool, or ask for a license or terms.

#### Scenario: A test that needed installs runs
- **WHEN** a person presses Play on the Embedded Headset package test with every item ready
- **THEN** its window shows the test's own step and substep dots, with no install, license, setup or build page, and its title is the first step's name

#### Scenario: An item goes missing after Play
- **WHEN** an item was ready at Play and is no longer ready when the run uses it or when the run fails
- **THEN** the run ends with "… is no longer ready. See Prerequisites." and the item shows under Prerequisites

#### Scenario: A new Debug Test
- **WHEN** any test's window text asks for an install, an update, a license or terms
- **THEN** the control panel's tests fail and name the text

### Requirement: The Debug Test window shows its running state as a dot
A running Debug Test's window SHALL show its running state as the status dot a running app's row shows, on the window's top-right corner at that row's corner spacing, and not as a badge beside the step count. The dot SHALL have an accessible name and SHALL NOT meet the drag handle or the title. The window's large line SHALL say Running until the step gives its own instruction, question or wait.

#### Scenario: A test runs
- **WHEN** a test runs a step that shows no instruction of its own
- **THEN** the window shows the green dot named Running on its top-right corner, the step count alone under the title, and Running on its large line

#### Scenario: A blocked run
- **WHEN** the run waits on a recovery question
- **THEN** the dot takes the warning colour and is named Blocked, and the large line says what is wrong

#### Scenario: The Apps list
- **WHEN** an app runs
- **THEN** its row's dot looks and sits as before, drawn by the same design-system rules as the test window's

### Requirement: Tests badges sit where Results badges sit
The badges of a Debug test's Tests list SHALL keep a row's right space from the shared row token, as Results' badges do, so switching between Tests and Results keeps the first row's badge at the same right edge and height.

#### Scenario: Switching tabs
- **WHEN** a test with a saved result is shown in a wide or a narrow window and the person switches between Tests and Results
- **THEN** the first row's badge keeps its right edge and its top and bottom, and the tab panel does not move

### Requirement: A result's ZIP has one copy button
An opened Debug test result SHALL copy its ZIP with the result's own copy button, which a keyboard reaches and which stays in sight while the result is open; the ZIP's row SHALL keep only Show in Explorer. A run saved without a ZIP SHALL keep a copy button on each file.

#### Scenario: Opening a result
- **WHEN** a person opens a result that has a ZIP
- **THEN** the ZIP row shows Show in Explorer and no copy button, and the result's copy button stays in sight while it is open

### Requirement: Headset preparation failures identify their cause

An unknown headset preparation failure SHALL show a short line naming the failed step, the first sentence of its reason without local paths, and how to find details.

#### Scenario: Headset package build fails
- **WHEN** a headset package preparation job fails for an otherwise unknown reason
- **THEN** the Prerequisites job window names the failed package build and shows the first useful reason without local paths in its warning block; full detail stays in the job log

#### Scenario: No reason is available
- **WHEN** headset preparation fails without a reason
- **THEN** the window retains its generic step failure message

### Requirement: Debug Test builds are Prerequisites before Play

Everything a Debug Test needs built, or brought by Update, SHALL be listed in the page's Prerequisites, one row per item: the XR Build host, the hand tracker, its camera recorder, the bench:hands commands, Ascendis's build and Smoothing. A missing item SHALL offer Rebuild or Update, which run as the panel menu runs them. Play SHALL stay disabled, with a short reason, until every item is ready, and the start SHALL read them again.

#### Scenario: A stale hand tracker
- **WHEN** a person selects Camera view on Desktop and the hand tracker is older than its source
- **THEN** Prerequisites shows XR Build host Ready and Hand tracker with Older than its source and Rebuild
- **AND** Play is disabled with the tooltip Rebuild Hand tracker first, and Rebuild opens the panel's Rebuild window; once it ends the rows are read again

#### Scenario: A workspace without bench:hands commands
- **WHEN** a person selects Tune and the workspace's bench:hands lacks a command a step uses
- **THEN** the bench:hands row names the missing command and offers Update

#### Scenario: The start reads them again
- **WHEN** a build stops being ready between the last read and Play
- **THEN** the start refuses with the item and the job to run under Prerequisites, such as Hand tracker is not ready. Rebuild it under Prerequisites., and the test does not start

#### Scenario: What each test lists
- **WHEN** a person selects a camera or skeleton layer test
- **THEN** Camera view lists the host and hand tracker; Recordings lists the camera recorder and bench:hands; Turn and Tune list the host, hand tracker, camera recorder, bench:hands and Ascendis; Shake lists Smoothing for its steps with a skeleton layer

### Requirement: Prerequisites row buttons are the setup button

Every button in a Debug Test's Prerequisites rows SHALL be the setup button the Hands page's layer Install uses. A row SHALL show its name on the left and, at the right, its button when it has one, then one state badge: Ready, its job's word while it runs, Failed with the reason under the row, or an amber Not ready, the amber of Asleep. Names SHALL carry no state, and rows SHALL keep one height, with badges lined up at the right edge and long names and details wrapping at 390 pixels.

#### Scenario: A row with Install
- **WHEN** Prerequisites shows the Packaging library row with its license and Install beside Ready rows
- **THEN** Install sits before its amber Not ready badge, every row has one height, and the badges' right edges line up

#### Scenario: A row waits for another
- **WHEN** Test app on the Quest waits for Test app package
- **THEN** it reads Not ready, with Needs Test app package first under its name

#### Scenario: A row's job runs or fails
- **WHEN** a row's job runs and then fails
- **THEN** its badge reads the job's word, such as Preparing, then Failed with the reason under the row, and Play stays disabled

#### Scenario: A narrow window
- **WHEN** the page is 390 pixels wide with the XR Build Dev row waiting for the Quest
- **THEN** its name and detail wrap and stay readable, and its badge stays at the right edge

### Requirement: Prerequisites fold to a summary

The Prerequisites card SHALL fold from a chevron at its heading's right, remembered as other folding cards are. Folded, its heading SHALL show "X of Y Ready", counting rows with a state and no notes, green when all are ready and amber otherwise, then at most one state to act on that is not an install, worded as its row: Busy first, then Disconnected or Asleep. Asleep SHALL not read as a blocker, since Play wakes the Quest.

#### Scenario: Folded with the Quest asleep
- **WHEN** a person folds Prerequisites while every row is ready and the Quest reads Asleep
- **THEN** the heading shows a green "3 of 3 Ready" and a neutral Asleep, and Play stays enabled

#### Scenario: Folded with the Quest disconnected
- **WHEN** the Quest reads Disconnected
- **THEN** the heading shows an amber "2 of 3 Ready" and an amber Disconnected, Play is disabled with the Quest's reason, and the card stays folded after a reload

### Requirement: Debug Test preparation is a Prerequisites row before Play

Everything a Debug Test builds, copies, transfers, installs, exports or verifies SHALL be a Prerequisites row with its own button, made ready before Play. One press SHALL do that row and every missing row before it, in order, with the panel's progress and a failure reason on the row. A row SHALL be ready only for the exact app, sources, settings and Quest the test uses, and a ready one SHALL be reused.

#### Scenario: The embedded package test
- **WHEN** a person selects Embedded Headset package with Headset setup ready and nothing built
- **THEN** Prerequisites shows Test app package with Build, Test app on the Quest needing it first, and last Exactly one Quest connected over USB
- **AND** Build builds the package and, with the Quest connected, installs it, and Play stays disabled until both read Ready

#### Scenario: A second run
- **WHEN** a person runs the same test again with the same app, sources, settings and Quest
- **THEN** every preparation row reads Ready and nothing is built, copied or installed again

#### Scenario: Something changed
- **WHEN** the app's sources, UI Kit, its saved Headset settings or XR Build changed, or another Quest is connected
- **THEN** the affected row reads missing with the reason and its button, and Play is disabled until it is ready

#### Scenario: A step over Wi-Fi
- **WHEN** a person selects a headset step that runs over Wi-Fi
- **THEN** Prerequisites shows Wi-Fi to the Quest with Set up before the Quest row, and a step over Wi-Fi alone ends on Quest connected over Wi-Fi without needing the cable

#### Scenario: A check prepares after Play
- **WHEN** a check source other than the preparation module asks the panel for a copy or a package, or installs or removes an app on the Quest
- **THEN** the control panel's tests fail and name the file and line

### Requirement: Prerequisites lists only rows with a state

Prerequisites SHALL list only what must be done or true before Play, each row with a state the panel reads. What the person does during a test, such as wearing the headset, SHALL be asked by the test when it is time and SHALL NOT be a row. The shared code SHALL accept no row without a state.

#### Scenario: A headset test
- **WHEN** a person selects a headset test
- **THEN** the last row is the connected Quest, with nothing under it

#### Scenario: A row without a state
- **WHEN** a test's rows include one with no state
- **THEN** the control panel's tests fail and name the test, platform and step

### Requirement: The folded Prerequisites header shows one true count

The folded Prerequisites header SHALL take each badge's word and colour from its row and count only rows that read Ready, Connected or Free. It SHALL show a count only once every row is read, drawing until then the last result for the same test, platform, app and steps, or Refreshing when none is known, with the rows' names. A remembered result SHALL NOT let Play start before the new read. The panel SHALL read the rows at once.

#### Scenario: An asleep Quest
- **WHEN** every other row reads Ready and the Quest reads Asleep
- **THEN** the header shows one fewer than all Ready and an Asleep badge in the row's colour

#### Scenario: A slow read
- **WHEN** a page loads with nothing known and one row's read takes longer than the others
- **THEN** the header reads Refreshing, then the one true count, and never a count of the rows read so far

#### Scenario: A reload
- **WHEN** the page loads again for a selection read before
- **THEN** the header shows the last count at once, Play waits for the new read, and the header changes only if the result did

### Requirement: Every test window has one layout
A Debug Test window SHALL show the test's name, the step's name as its title, the step count with one row of dots for the whole test, then one status line that says what is going on now or what broke. It SHALL show no second bold title, no numbered preparation list and no Running pill.

#### Scenario: The rows
- **WHEN** any test window opens
- **THEN** the name is small at the top, the step is the large title, the count is alone (such as `2 of 5`) with the dots at its right, and the status line is regular weight at 18.4px
- **AND** a timed wait shows a large monospaced countdown at the status line's right with no label, and a wait with nothing to do shows a spinner and `Nothing to do`

#### Scenario: One status line
- **WHEN** a step runs, waits, asks or fails
- **THEN** exactly one status line shows under the step count, and it changes as the run moves

#### Scenario: The dots of a long test
- **WHEN** the row of dots for the whole test does not fit the window's width
- **THEN** only the current step's dots show

#### Scenario: A problem
- **WHEN** a test is blocked or fails
- **THEN** the status line says what broke, and a warning block says what to do (amber) or what failed (red), with no icon

#### Scenario: Questions and answers
- **WHEN** a step asks a question
- **THEN** answers show as buttons 44px tall, **Other** stays highlighted while it opens **What did you see?** with **Save**, and a press that confirms keeps one primary button in its own words

#### Scenario: A run that ends by itself
- **WHEN** a run ends without **Stop**
- **THEN** its window stays with the outcome badge, what broke and **Close** as the only button, and **Stop** closes the window at once

#### Scenario: Resizing
- **WHEN** the window is scaled with its bottom-right handle
- **THEN** every row scales in proportion

#### Scenario: A failed run reaches its result
- **WHEN** a run ends in failure, even if some observations were recorded
- **THEN** the result says what failed rather than reporting successful measurements

### Requirement: Headset Environment comparison
Debug Tests SHALL prepare matched Color and HDR packages before Play and compare the variants within the shared five-minute Play-to-Results deadline. The report SHALL state package sizes, launch-to-first-frame, HDR load time and frame times, identifying unread values as missing. Technical readings SHALL be collected off-head, with a wearer asked only for a visual observation.

#### Scenario: Preparation is stale
- **WHEN** the selected app or build inputs change after a package is prepared
- **THEN** the corresponding preparation is no longer ready

#### Scenario: A session changes while measuring
- **WHEN** the headset document or session changes during a sample
- **THEN** the earlier session's frames are not reported as the current sample
- **AND** cleanup does not stop a replacement run

### Requirement: A repeated cause is said once

A failed Debug Test's reason SHALL say once a cause its check finds in several parts of one subject, naming each part,
and Output SHALL list each fault it stands for. The test window SHALL show the whole reason.

#### Scenario: One cause for several clips
- **WHEN** the Recorder video test finds the same wrong size in its h264 2D, h264 3D, resize and app-end clips and another cause in the app-end clip
- **THEN** the reason reads `Video h264 2D, h264 3D, resize, app end: <the size cause>` followed by the other cause as its own sentence
- **AND** Output has one line for each of the five faults

#### Scenario: Causes of different subjects
- **WHEN** a check finds faults whose subjects differ, such as `Stays Connected while plugged in: no.` and `Asleep only when asleep: no.`
- **THEN** the reason keeps each as it is
