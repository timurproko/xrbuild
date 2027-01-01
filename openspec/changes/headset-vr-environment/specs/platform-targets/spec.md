## ADDED Requirements

### Requirement: Headset VR Environment is portable

The saved Headset Environment SHALL be a Headset-only portable value (an sRGB color); an absent value SHALL mean the app's own background. Run, Build and Publish SHALL stamp it with the headset output for VR, and a fixed MR delivery SHALL stamp none.

#### Scenario: Legacy HDR value

- **WHEN** the stored value carries a view or preset
- **THEN** it is ignored and the color, if any, applies

### Requirement: Runtime draws the Environment only where it owns the background

The runtime SHALL draw the chosen Color behind content only when VR is selected, the app sets no `scene.background` and the passthrough-background opt-out is not set; it SHALL NOT change app lighting or renderer values. A drawn frame SHALL confirm a live choice only when that frame drew it, and the headset photo SHALL include the Color in both eyes.

#### Scenario: Output or session changes

- **WHEN** a pick is still unconfirmed when Output changes, the immersive session ends or eight seconds have passed since it was picked
- **THEN** it is not admitted, served, drawn or confirmed, a reply read before the last session ended, or one the host gave to another page, changes nothing (neither a pick it carries nor its omission), and the last confirmed color stays

#### Scenario: App background

- **WHEN** the app sets its own `scene.background`
- **THEN** the chosen Color is not drawn

#### Scenario: MR fallback

- **WHEN** the saved Output is MR and the browser runs native VR
- **THEN** no Environment is drawn or confirmed
