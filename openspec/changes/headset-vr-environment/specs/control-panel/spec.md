## ADDED Requirements

### Requirement: Headset VR Environment control

For a Headset app with Output VR, Build Display SHALL show an Environment section directly under Output with a Color swatch and no View type select. Output MR SHALL hide Environment without discarding the choice. An app saved with an HDR choice by a test build SHALL open as Color.

#### Scenario: Choose a color

- **WHEN** the person picks a color
- **THEN** it is saved with the app's Headset choices and applies to Run, Build and Publish

#### Scenario: Output MR

- **WHEN** Output is MR
- **THEN** Environment is hidden and the saved color is kept

### Requirement: Live Environment during a Headset Run

During an eligible Headset Run the panel SHALL apply a Color change from Display without restarting the session, keep the last confirmed color visible, and disable only the swatch with "Refreshing" until a drawn frame confirms it or a concise warning says it could not be confirmed. Build's copy SHALL stay locked while the app runs.

#### Scenario: Stop

- **WHEN** the Run stops
- **THEN** the saved color applies again
