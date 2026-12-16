# App runtime delta

## MODIFIED Requirements

### Requirement: Apps render with their chosen quality

The runtime SHALL apply anti-aliasing, render scale, quality and ambient occlusion choices to supported browser, desktop and 3D display runs and report them through `runtime.rendering`. An unset preset SHALL preserve authored lighting. An explicit ambient occlusion or render scale choice SHALL take precedence over a preset default.

#### Scenario: MSAA is applied per eye

- **GIVEN** an app whose Anti-aliasing is MSAA 4x
- **WHEN** it runs side by side on a 3D display
- **THEN** each eye is drawn through a four-sample render target into its own half of the canvas

#### Scenario: An app without settings renders as before

- **WHEN** an app with no rendering settings runs
- **THEN** the renderer uses the browser's multisampling in 2D, none side by side, at render scale 1, with ambient occlusion Off and no shadow or bloom override

#### Scenario: Apps read the settings

- **WHEN** an app reads `runtime.rendering`
- **THEN** it gets the anti-aliasing mode, its samples and filter, and the render scale of this run
- **AND** it gets the selected quality preset and its shadow map size and filter softness recommendations, bloom allowance, and resolved ambient occlusion mode

#### Scenario: Explicit settings take precedence over preset defaults

- **GIVEN** the app has an explicit render scale of 100% and ambient occlusion Off
- **WHEN** it runs with a quality preset whose defaults differ from those choices
- **THEN** it still uses 100% and Off and exposes the other selected profile recommendations without rewriting app-authored lights or effects

## ADDED Requirements

### Requirement: Ambient occlusion shades each opaque eye independently

In the runtime-managed WebGL scene path, ambient occlusion SHALL operate only on opaque scene lighting, using the current eye's depth and projection. Glass, UI, tracked hands and the scene cursor SHALL neither generate nor receive screen-space ambient occlusion. Off SHALL omit the AO pass. Half and Full SHALL use half and full per-eye render dimensions respectively.

#### Scenario: Tracked side-by-side view

- **GIVEN** ambient occlusion is Half or Full and the left and right eyes have different off-axis projections
- **WHEN** the runtime draws both eyes
- **THEN** each eye gets contact shading from its own depth and projection, with no samples crossing the seam or reused from the other eye

#### Scenario: Protected content crosses a shaded surface

- **WHEN** glass, UI, a tracked hand or the scene cursor overlaps shaded opaque geometry in a supported view
- **THEN** opaque contact shading remains in the scene but does not darken the protected draw or change its visibility, depth ordering or blend behavior

#### Scenario: Projection or mode changes during a run

- **WHEN** the user switches between perspective and orthographic or between mono and side by side, changes render scale or turns ambient occlusion Off
- **THEN** the following supported view uses only its current projection and target size or draws without ambient occlusion when Off

#### Scenario: Immersive WebXR keeps its compositor

- **WHEN** a configured app enters an immersive session
- **THEN** it keeps the existing headset-owned render path without the desktop ambient occlusion pass, and the saved choice is still available when it returns to a supported view

#### Scenario: An app owns its post-processing

- **WHEN** the runtime is not responsible for the app's post-processing
- **THEN** it exposes the selected profile without inserting a second ambient occlusion pass into that app's pipeline
