## MODIFIED Requirements

### Requirement: Themes supply complete visual styles

A UI Kit theme SHALL supply geometry, material, state-colour and applicable typography styling for every public control and visual primitive. The built-in Default, Accent, Glass and Hardware themes SHALL cover every supported variant. Accent, Glass and Hardware SHALL visibly differ in mesh profiles and material treatment, not only colours. A saved selection of the retired Chamfer style SHALL resolve to Accent.

#### Scenario: Complete themed control collection
- **WHEN** an app uses Board, pill and round text/icon Buttons, Switch, Segmented, continuous and stepped Sliders, Dial, Trackball, Dialog, Label, Icon and GlassEdge with any built-in theme
- **THEN** every element, title/status, feedback cue and internally owned Close control uses a complete coherent style without missing visual roles

#### Scenario: Geometry-style difference
- **WHEN** corresponding Default and Accent controls are shown in matching rest and active states
- **THEN** Accent presents solid accent capsules and pucks with soft fillets, a faceted sample-head trackball model, controls without wells, a solid satin dialog panel, a capsule segmented control, an upright capsule slider thumb with one white line and a slider that fills inside its dark channel, with consistent satin materials and legible feedback

#### Scenario: Glass style
- **WHEN** controls are shown with Glass
- **THEN** buttons and the dial are clear, blurred glass lighter than what is behind them with a bright edge and a soft contact shadow; sliders, switches and tabs share one dark recessed channel style with white knobs concentric with the channel ends and a light slider fill that hides behind the knob at zero; only the selected tab shows a highlight; and the dialog is a frosted sheet

#### Scenario: Hardware style
- **WHEN** controls are shown with Hardware
- **THEN** buttons are dark square keys in bezels with a lit outline, the switch is a housing with a thumb block and a state light strip, tabs are keys with bottom light strips lit when selected, the dial is a knob with a light pointer and radial ticks lit up to its value, and the slider is a rail with a block thumb carrying a light slot the size of the dial pointer

#### Scenario: Text and icons on Accent bodies
- **WHEN** a Button shows text or an icon on its solid accent body with Accent
- **THEN** the text and icon use the theme's ink for control bodies, while text elsewhere keeps the Default metrics and colour

#### Scenario: Retired Chamfer selection
- **WHEN** a project or app has Chamfer saved as its theme
- **THEN** it opens with Accent

#### Scenario: Invalid style selection
- **WHEN** a consumer supplies an unknown theme identifier or an incomplete theme definition
- **THEN** selection fails clearly without destroying the current visuals, interaction state or owned-resource accounting

### Requirement: Default preserves the reference appearance

Omitting a theme SHALL select Default and retain the existing appearance, authored geometry/materials, text metrics and visual animation, apart from the round icon and disabled light updates that apply to every theme. Default comparisons in deterministic views SHALL be byte-identical to the reference using matching rendering conditions. Theme support SHALL NOT change product renderer settings to satisfy this guarantee.

#### Scenario: Deterministic Default rendering
- **WHEN** reference and themed builds use matching viewport, camera, fixed clock, assets, input state and deterministic rendering configuration
- **THEN** their Default picture bytes match in mono perspective, orthographic and stereo, including controls, variants, applicable states and consuming app views, apart from the round icon and disabled emission updates

#### Scenario: Proof-only antialias control
- **WHEN** a proof harness identically disables antialiasing in reference and themed builds to eliminate measured nondeterminism
- **THEN** deterministic Default pairs remain byte-identical while the runnable apps retain their original renderer defaults

#### Scenario: Existing imperative consumer
- **WHEN** an existing non-component app imports UI Kit and uses its prior constructor forms without theme options
- **THEN** it retains Default behavior and rendering without requiring the component framework or a provider

### Requirement: Themes preserve layout and interaction parity

Themes SHALL NOT change target sizes, poke depths/travel, pinch anchors, volume bounds, layout anchors, timing, sounds, input arbitration or event/value semantics. Visual proportions and typography SHALL fit the reference allocation without reflow, overlap or unusable contact surfaces, except the Glass slider channel. All themes SHALL support identical mouse and hand-only behavior in mono and stereo.

#### Scenario: Paired input replay
- **WHEN** matching mouse and Mouse-disabled sampled-hand sequences exercise every control and behavior variant in perspective, orthographic and stereo
- **THEN** all themes produce equal ordered event traces, sources, values, capture/release behavior and sound triggers, with expected positive activations

#### Scenario: Full variant semantics
- **WHEN** any theme is used for segmented latch/momentary/reselection modes, slider detents, dial rotation, free/axis-locked trackball operation or dialog blocking and Close
- **THEN** existing behavior, interaction feel and target arbitration remain unchanged

#### Scenario: Contact and layout bounds
- **WHEN** a theme changes bevels, thickness, shape or typography
- **THEN** the original control footprint, contact plane, target envelope, text allocation and app layout remain usable without repositioning neighboring components

#### Scenario: Glass slider channel
- **WHEN** a Glass slider is shown at any value
- **THEN** its channel extends at most 7.5 mm past the original track at each end and the knob sits inside it at both ends

#### Scenario: Stereo hand and pointer overlap
- **WHEN** off-centre stereo hands operate controls while physical capture and emulated pointer input overlap
- **THEN** SDK projection/capture rules remain authoritative and no theme creates duplicate activation or re-enables native Mouse input when disabled

## ADDED Requirements

### Requirement: Disabled controls turn their lights out

A disabled control SHALL fade its emissive lights to off together with its disabled look, in every theme: Hardware lights go dark and its housings grey, and Glass dims and loses its edge light and colour. Enabling the control SHALL restore them. Status lines SHALL use the theme's muted text colour.

#### Scenario: Interactable off
- **WHEN** the UI Kit showcase turns Interactable off with Hardware or Glass
- **THEN** every other control's lights are off and its bodies clearly read as disabled, and turning it on restores them

### Requirement: Round Button icons share the dial line weight

In every theme a round Button's icon SHALL be 90 % of its former 22 mm size, and its stroke SHALL be as wide as that theme's dial pointer.

#### Scenario: Icon on a round Button
- **WHEN** a round Button shows an icon with any built-in theme
- **THEN** the icon is 19.8 mm across and its lines are as wide as the dial's pointer in that theme

### Requirement: Accent colour is adjustable

The Accent theme SHALL be buildable around any `#rrggbb` accent colour, keeping its id, so bodies and the selected key take that colour, hover and press a lighter tint of it, and the slider fill a half-white blend. The default colour SHALL reproduce Accent exactly. The UI Kit app SHALL expose that colour as an Accent color setting shown only while Accent is chosen.

#### Scenario: Orange accent
- **WHEN** the UI Kit app runs with Accent and the Accent color `#ff6a3d`
- **THEN** every Accent body, the selected key and the lit dial tick are orange, with unchanged layout and interaction

#### Scenario: Other themes
- **WHEN** Glass, Hardware or Default is chosen
- **THEN** the Accent color setting is hidden and has no effect
