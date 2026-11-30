## ADDED Requirements

### Requirement: App item run dot and Preset label

An app item in the project list SHALL show its run-state dot in the item's top-right corner. An app's Settings tab SHALL label its hand preset choice Preset under the Hands heading.

#### Scenario: Running app
- **WHEN** an app is starting, running, paused or stopping
- **THEN** its item shows the coloured run dot at the top-right corner

#### Scenario: Hands settings
- **WHEN** an app's Settings tab shows the Hands group
- **THEN** its preset field is labelled Preset
