# Spec Delta

## ADDED Requirements

### Requirement: Packaged XR startup follows the resolved Headset run mode

A generated headset launch SHALL convey its frozen Headset run mode to the runtime. Immersive SHALL request a supported immersive session after initialization using existing session machinery. Framed SHALL suppress all automatic immersive entry, including URL requests, source auto-entry options and session-grant callbacks, but SHALL retain explicit Enter on capable browsers. AR versus VR session kind SHALL remain a separate choice.

#### Scenario: Immersive launch

- **WHEN** a generated Immersive launcher opens bundled or published app content in a capable browser
- **THEN** the runtime requests the supported immersive session without requiring an in-page Enter click
- **AND** duplicate startup or session-grant signals do not create concurrent requests

#### Scenario: Framed overrides automatic requests

- **WHEN** a generated Framed launch loads app code that requests automatic entry or receives a session-grant event
- **THEN** no automatic immersive session request is made

#### Scenario: Explicit entry remains available

- **WHEN** a person explicitly chooses Enter after a Framed launch in a capable browser
- **THEN** the runtime may start an immersive session through the existing explicit-entry path

#### Scenario: Preset-specific online launch

- **WHEN** the same published app is opened by packages built from different Headset start-mode presets
- **THEN** each generated launcher conveys its own frozen initial mode and the page follows that mode without republishing solely to change the preset

#### Scenario: Unmarked browser or native host run

- **WHEN** an ordinary Browser page has no packaged start-mode metadata or the app runs inside the native host
- **THEN** its prior startup behavior is unchanged

#### Scenario: Unsupported or denied immersive session

- **WHEN** the requested immersive session is unavailable or refused
- **THEN** the app reports the actual capability or permission failure and does not report successful immersive entry
