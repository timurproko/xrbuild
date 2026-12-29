## MODIFIED Requirements

### Requirement: Apps choose how large their 3D scene is drawn

The runtime SHALL expose Upscale (Off, 75%, 67%, 50%, 40%, 33% or 25% of each eye's output, default Off) and Upscaler (Linear or FSR1, default FSR1) as `runtime.rendering.upscale` and `.upscaler`, and the per-eye scene size, which is the per-eye output times Render scale times Upscale. It SHALL report to a managed panel whether the runtime, the app or nothing applies Upscale, and log each change of scene size.

#### Scenario: Apps read the scene size

- **GIVEN** an app on a 3840x2160 eye with Render scale 100% and Upscale 50%
- **WHEN** it reads `runtime.sceneSize`
- **THEN** it gets 1920x1080

#### Scenario: Upscale resolves like the other rendering fields

- **WHEN** Upscale is set by the launch parameters `app-upscale` and `app-upscaler`, the baked page settings or `RuntimeOptions.rendering`
- **THEN** the first valid source in that order wins, and `runtime.sceneSize` and the `upscaledSceneSize` helper give the scene size

#### Scenario: An app applies Upscale itself

- **GIVEN** an app that declares `rendering: { upscale: 'app' }`
- **WHEN** it runs under a managed panel
- **THEN** its baseline report says the app applies Upscale and which Upscaler types it runs

#### Scenario: Nobody applies Upscale

- **GIVEN** a run with Upscale 50% whose app declares `rendering: { passes: false }` and not `upscale: 'app'`
- **WHEN** the run reports its baseline
- **THEN** the report says Upscale is unused and the scene size equals the eye size

#### Scenario: The runtime applies Upscale for standard apps

- **GIVEN** an app that declares neither `rendering: { upscale: 'app' }` nor `passes: false`, in a desktop or 3D display run
- **WHEN** Upscale is 75%, 67%, 50%, 40%, 33% or 25%
- **THEN** each eye draws its scene through the selected anti-aliasing and ambient occlusion into a colour and depth target of the Upscale size, enlarges it into the eye viewport with the Upscaler type, Linear filtering or FSR1, and writes the reduced depth, then draws only the overlays at full output with the scene's lights and environment
- **AND** the overlays are the registered Kit UI roots and UI layers, hands, scene cursor, controller rays, return control and debug close, so their edges and Kit glass frost use the finished eye
- **AND** ambient occlusion runs at the reduced size
- **AND** the run reports `runtime` and the types Linear and FSR1

#### Scenario: Upscale Off and other views draw directly

- **WHEN** Upscale is Off, the view is the icon view or a WebXR session, or the GPU uses reversed or logarithmic depth
- **THEN** each eye is drawn exactly as without Upscale

#### Scenario: The Debug renderer topic shows the scene size

- **WHEN** a client watches the Debug Renderer topic
- **THEN** it receives the scene width and height beside the eye size

#### Scenario: A change of scene size is logged

- **WHEN** Upscale changes to 50% Linear in an app that applies it
- **THEN** the console shows `[render] upscale 50% linear: scene 1920x1080 of 3840x2160 per eye (app)` once

#### Scenario: Shares below half

- **GIVEN** a 3840x2160 eye with Render scale 100%
- **WHEN** Upscale is 40%, 33% or 25%
- **THEN** the scene size is 1536x864, 1267x713 or 960x540

#### Scenario: FSR1 enlarges each eye

- **GIVEN** the runtime applies Upscale 50% with the Upscaler FSR1, in stereo, with Eye width Full or Panel
- **WHEN** each eye is drawn
- **THEN** EASU enlarges the reduced colour to the eye's output size, RCAS sharpens it, and the edges are sharper than Linear's
- **AND** the reduced depth is written as with Linear, so the overlays drawn next are occluded by the scene
- **AND** it works at every Upscale level

#### Scenario: Grain is added after sharpening

- **GIVEN** a dark flat scene at Upscale 50% FSR1 with `setGrain(0.017)`
- **WHEN** the eye is drawn
- **THEN** the grain is added after RCAS and varies about 4 levels of 255 between neighbouring pixels, as with Linear

#### Scenario: FSR1 is the default Type

- **WHEN** no source chooses an Upscaler
- **THEN** `runtime.rendering.upscaler` is FSR1, and a source that chooses Linear keeps Linear

#### Scenario: Type switches the active filter during a run

- **GIVEN** the WebGL runtime applies Upscale
- **WHEN** the Upscaler Type alone switches from Linear to FSR1 or FSR1 to Linear
- **THEN** subsequent frames use the selected filter at the unchanged scene size, without restarting the run
