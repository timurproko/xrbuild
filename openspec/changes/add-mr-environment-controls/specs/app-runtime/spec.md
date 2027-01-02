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
