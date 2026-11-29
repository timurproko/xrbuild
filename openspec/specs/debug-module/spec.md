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
