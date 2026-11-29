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

Core SHALL publish a frame topic (fps, frame time, average, 1% low, 0.1% low, render time, hand latency), a session topic (uptime, clients, hand state, tracking rate, hand count, eye size) and a camera topic with the input provider's image streams.

#### Scenario: Frame lows
- **WHEN** an app has rendered at least 1024 frames while the frame topic is watched
- **THEN** the frame card shows average fps and the 1% and 0.1% lows of those frames, coloured by the declared thresholds

#### Scenario: No camera stream
- **WHEN** the input provider publishes no image for a stream
- **THEN** the camera card shows that stream as having no stream

### Requirement: Debug page composes a board of cards

The primary menu SHALL offer Debug when the debug plugin is enabled. The page SHALL show a board of cards for the active preset and a library of available cards grouped by source. A person SHALL be able to add, remove and reorder cards.

#### Scenario: Add and remove
- **WHEN** a person ticks a card in the library and later removes it from the board
- **THEN** the card appears at the end of the board, then disappears, and the library reflects both states

#### Scenario: Reorder
- **WHEN** a person drags a card onto another card
- **THEN** it takes that position and the order persists after reload

#### Scenario: No app running
- **WHEN** no app is running
- **THEN** the board keeps its cards with empty values and remains editable

#### Scenario: Unavailable source
- **WHEN** a preset lists a topic that nothing publishes
- **THEN** its card stays in place marked unavailable and the library shows the reason

#### Scenario: Plugin disabled
- **WHEN** the debug plugin is absent or disabled
- **THEN** the menu has no Debug entry and the selected app's entire Debug block is hidden without an unavailable selector or explanation

### Requirement: Debug presets are stored in the workspace

Presets SHALL be stored in the selected workspace, not the browser. The presets menu SHALL select, add, rename, duplicate and delete presets and reset built-in defaults. A board edit SHALL save into the active preset.

#### Scenario: Preset survives another browser
- **WHEN** a person edits a preset and opens the panel in another browser
- **THEN** the same presets and card order are shown

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults
- **THEN** Performance, Cameras and Everything return to their built-in cards and user-created presets remain

#### Scenario: Interrupted save
- **WHEN** a save is interrupted
- **THEN** the previous preset file remains readable

### Requirement: Each app selects a debug preset

An app's personal run settings SHALL offer the global default, any preset, or None through a dropdown on the right of its Debug card header, not in Develop controls. When Debug is available, the selected app's Debug card SHALL remain visible across workflow tabs and run states. Unavailable Debug and unsupported apps SHALL hide the entire Debug block without an unavailable selector or explanation. Choices SHALL retain existing per-app persistence and launch/package semantics.

#### Scenario: App with its own preset
- **WHEN** an app selects Cameras and is started
- **THEN** its Debug card shows the Cameras preset's cards with live values

#### Scenario: App set to None
- **WHEN** an app selects None
- **THEN** its Debug card and header dropdown remain visible with an off explanation, and nothing watches debug topics for it

#### Scenario: Selected preset was deleted
- **WHEN** an app's selected preset no longer exists
- **THEN** the app uses the global default and its setting shows that fallback

#### Scenario: Debug unavailable
- **WHEN** Debug cannot load for the selected app, including before required setup or rebuild, or the app is unsupported
- **THEN** the entire Debug block is hidden, without hiding independent run warnings or errors

#### Scenario: App stopped or another workflow tab selected
- **WHEN** Debug is available and the app is stopped or the person switches between Develop, Publish, Build and Settings
- **THEN** its Debug card and dropdown remain available and preset cards show their no-data states

#### Scenario: Uncluttered header
- **WHEN** the app's Debug card is shown
- **THEN** its header offers the dropdown with an accessible name but no tooltip, visible Profile label or Open Debug link

#### Scenario: Widget headings
- **WHEN** debug widgets are rendered on the app page, Debug page or hosted overlay
- **THEN** each widget header shows its title without the repeated source-group subtitle, and the Debug library retains source grouping

#### Scenario: Change profile while running
- **WHEN** a person selects another profile in the Debug header while the selected app runs
- **THEN** its page immediately shows that profile and saves the choice for future launches and packages without changing the running overlay snapshot

#### Scenario: Another app is running
- **WHEN** a person selects an app other than the running app
- **THEN** the Debug header and cards belong to the selected app and do not display the other app's live data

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

The overlay SHALL show the cards of the app's resolved preset in board order, docked at the preset's position with its opacity and size. It SHALL NOT intercept pointer or hand input, and SHALL watch debug topics only while visible.

#### Scenario: Same cards as the board
- **WHEN** a preset lists frame then cameras and the overlay is shown
- **THEN** the overlay shows the frame card then the cameras card with live values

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

A package SHALL include the card library and the debug preset the app resolves to when it is built, and the shortcut SHALL work in the package without the panel. A package of an app set to None SHALL contain no debug configuration and no card library files.

#### Scenario: Packaged app with a preset
- **WHEN** an app using Performance is packaged and run on a machine without the panel
- **THEN** the shortcut shows the Performance cards

#### Scenario: Packaged app set to None
- **WHEN** an app set to None is packaged
- **THEN** the package holds no debug files and the shortcut does nothing

### Requirement: The host publishes machine load

The host SHALL publish a machine topic once a second while it is watched, with CPU load, GPU load, memory in use and video memory in use, and their totals. It SHALL NOT sample while unwatched. A value that cannot be measured SHALL be omitted without affecting the others.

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

The built-in Performance and Everything presets SHALL include the machine, renderer and system cards. Presets a person has edited SHALL NOT change.

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults after this change
- **THEN** Performance lists frame, session, machine, renderer and system

#### Scenario: Edited preset
- **WHEN** a person edited Performance before this change
- **THEN** its cards stay as edited and the new cards are offered in the library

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

A plugin manifest SHALL declare its debug topics with title, group, kind and fields. The Debug library SHALL list them without an app running and SHALL state why a card is unavailable. A plugin SHALL NOT supply cards, layouts or panel code for them.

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
- **WHEN** an app declares a metrics topic and publishes a counter
- **THEN** the library lists the card under the app's name while it runs, and the card shows the counter

#### Scenario: Outside the app namespace
- **WHEN** an app tries to declare a topic outside the app namespace
- **THEN** the call is rejected with an error and nothing is published

### Requirement: Debug pages share a responsive widget grid

The app's Debug card and the dedicated Debug page SHALL arrange widgets with the same responsive grid rules, spacing and selected preset order. The grid SHALL fit the available container width without horizontal overflow. App-page widgets SHALL remain read-only while the Debug page retains its editing controls.

#### Scenario: Wide and narrow containers
- **WHEN** either page has room for multiple widget columns or is narrowed below one normal widget width
- **THEN** both pages use the same number of columns for the same available width, reducing to one fitting column in narrow space

#### Scenario: Preset order
- **WHEN** the selected preset contains Frame, Session, Machine, Renderer and System in that order
- **THEN** both page grids place widgets in that row-major order without app-page remove or drag controls

### Requirement: Idle debug widgets omit repetitive run-state notices

All debug widgets SHALL keep their empty values and layouts without repeating a no-app-running message when idle. Actionable source diagnostics SHALL remain visible, and the Debug page's shared run status and library explanations SHALL remain available.

#### Scenario: Idle widgets
- **WHEN** no app is running and core, app or plugin widgets are shown
- **THEN** their layouts remain with empty values and no repeated no-app-running note or empty note row

#### Scenario: Actionable source issue
- **WHEN** a widget's plugin is disabled or a running app does not publish its topic
- **THEN** the widget continues to explain that source issue
