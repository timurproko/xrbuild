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
- **THEN** the menu has no Debug entry and the app page shows no Debug card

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

An app's personal run settings SHALL offer the global default, any preset, or None. The app page SHALL show the app's resolved preset live in a Debug card in place of the Analytics card and Cameras toggle.

#### Scenario: App with its own preset
- **WHEN** an app selects Cameras and is started
- **THEN** its Debug card shows the Cameras preset's cards with live values

#### Scenario: App set to None
- **WHEN** an app selects None
- **THEN** its page shows no Debug card and nothing watches debug topics for it

#### Scenario: Selected preset was deleted
- **WHEN** an app's selected preset no longer exists
- **THEN** the app uses the global default and its setting shows that fallback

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
