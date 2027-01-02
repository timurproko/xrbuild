## MODIFIED Requirements

### Requirement: Headset VR Environment is portable

The saved Headset Environment SHALL be a Headset-only portable value: an sRGB Color for VR and, for MR, Brightness, Tint and Tint Strength, each left out at its default (100 %, `#ff9a4a`, 0 %); an absent value SHALL mean the app's own background. Run, Build and Publish SHALL stamp the Color with the headset output for VR, and the MR look for MR; a fixed MR delivery SHALL stamp no Color and a fixed VR delivery no MR look.

#### Scenario: Legacy HDR value

- **WHEN** the stored value carries a view or preset
- **THEN** it is ignored and the color, if any, applies
