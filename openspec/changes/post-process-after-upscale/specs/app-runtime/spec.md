# App-runtime spec delta

## ADDED Requirements

### Requirement: Post-processing always runs after Upscale

The runtime SHALL let apps register post-processing effects (grade, film grain, vignette, flares, glow) as `runtime.postProcess`, and SHALL run them after Upscale and colour conversion, at full output resolution, once per eye, in its last draw into the eye viewport. Every effect takes the same place; none is placed by effect-specific code.

#### Scenario: Grain stays at output scale through Upscale

- **GIVEN** a dark flat scene at Upscale 50% Linear with `setGrain(0.017)`
- **WHEN** the eye is drawn
- **THEN** the output varies by about 4 levels of 255 between neighbouring pixels, not in 2x2 blobs
- **AND** without a request the output stays flat

#### Scenario: Effects follow the passes' order

- **GIVEN** a grade registered with order -1, a vignette with the default order and film grain
- **WHEN** the runtime builds its last draw
- **THEN** it runs the grade, then the vignette, then the grain

#### Scenario: Anti-aliasing and ambient occlusion routes add it last

- **GIVEN** Upscale Off with MSAA 4x
- **WHEN** an effect is registered
- **THEN** the effect runs on the display colour the passes produced, in the pass that writes to the canvas, not in the linear scene target

#### Scenario: Direct draws add nothing

- **WHEN** the runtime draws an eye with no passes, or in a WebXR session
- **THEN** it adds no post-processing and `postProcess.appliedIn(eye)` is false for that eye, so the app keeps its own

#### Scenario: Effects sample the finished image

- **WHEN** an effect, such as a flare, samples `postInput` at another position
- **THEN** it reads the finished image at output resolution, not the previous effect's result

### Requirement: Film grain is a post-processing effect

`runtime.postProcess.setGrain(strength)` SHALL register static per-pixel film grain of that peak-to-peak spread per channel in output colour, ordered after the other effects; 0 removes it. Later Upscaler types SHALL run the chain after their own sharpening.

#### Scenario: Grain is removed

- **WHEN** an app calls `setGrain(0)`
- **THEN** the runtime adds no grain
