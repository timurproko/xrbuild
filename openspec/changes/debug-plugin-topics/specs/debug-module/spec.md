# Spec Delta

## ADDED Requirements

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
