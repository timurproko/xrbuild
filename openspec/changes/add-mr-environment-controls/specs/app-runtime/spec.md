## ADDED Requirements

### Requirement: MR Environment look

While Headset Output is MR, the runtime SHALL draw the saved Brightness and Tint as one premultiplied clear before the app
pass: coverage `1 − Brightness × (1 − Strength)` and colour `Strength × Tint`. It SHALL leave app content, the scene
background, lights and renderer values unchanged, and SHALL draw nothing at the default look.

#### Scenario: Look on both eyes

- **WHEN** Brightness is 50 % with Tint at Strength 0 %
- **THEN** each eye clears to colour 0 and alpha 50 %

#### Scenario: Live change

- **WHEN** a live Run changes Brightness, Tint or Strength while Output is MR
- **THEN** the control shows Refreshing until a frame shows the look, and Color requests are refused while Output is MR

#### Scenario: Saved values

- **WHEN** the values are at their defaults
- **THEN** none is saved, and Run, Build and Publish stamp the MR look only for MR

## MODIFIED Requirements

### Requirement: Private HDR measurement rendering
A privately stamped headset VR test SHALL show its saved Color until its selected HDR panorama is ready, then draw that panorama behind the app. A Color package SHALL carry no panorama; a test HDR package SHALL carry only its selected panorama and required notices. Ordinary VR Environment controls SHALL remain Color-only; MR has its own Brightness and Tint.

#### Scenario: An HDR panorama loads
- **WHEN** a private headset VR test starts with an HDR preset and its panorama is not ready
- **THEN** the saved Color is shown until the panorama is ready
- **AND** an obsolete panorama load cannot replace a newer choice

#### Scenario: A Color package is built
- **WHEN** the comparison prepares the Color variant
- **THEN** no HDR panorama is included
