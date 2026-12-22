# control-panel spec delta

## ADDED Requirements

### Requirement: Backend field in Runtime -> Render

Runtime -> Render SHALL show a Backend field (Auto or WebGL 2) that is saved like the other Render choices, applies at the next launch as the `app-backend` launch parameter and is carried by Run presets. While a run reports a WebGPU renderer, Anti-aliasing and Ambient Occlusion SHALL be disabled and the panel SHALL say that they and Upscale are not used on WebGPU yet.

#### Scenario: Choosing WebGL 2
- **WHEN** the user picks WebGL 2 while the app is stopped
- **THEN** it is saved, and the next launch opens with `app-backend=webgl`

#### Scenario: WebGPU run
- **WHEN** a run reports a WebGPU renderer
- **THEN** Anti-aliasing and Ambient Occlusion are disabled and the Render note says they and Upscale are not used on WebGPU yet
