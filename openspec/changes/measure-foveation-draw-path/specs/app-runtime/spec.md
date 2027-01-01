## ADDED Requirements

### Requirement: The headset readback names how the layer is drawn

The XR readback of a headset session SHALL include the projection layer's `ignoreDepthValues`, whether WEBGL_multisampled_render_to_texture is available, and the draw path: `direct` (three.js draws into the layer), `direct-multisampled` (into the layer, multisampled by the browser) or `copy` (into three.js's own 4-sample buffer, then copied into the layer). `copy` applies when the target multisamples and the layer keeps depth or the extension is missing.

#### Scenario: A layer that keeps depth with multisampling
- **WHEN** the projection layer reports `ignoreDepthValues` false and Anti-aliasing multisamples
- **THEN** the readback's draw path is `copy`

#### Scenario: Anti-aliasing Off
- **WHEN** the target does not multisample
- **THEN** the readback's draw path is `direct`

### Requirement: A test-only marker makes the projection layer without depth

A page carrying the `app-xr-no-depth` marker SHALL get a projection layer made without a depth format, so three.js keeps its own depth and draws into the layer multisampled when the extension exists. The marker SHALL hold when the layer is made again for a new Render scale or Anti-aliasing. A page without it SHALL make its layer as before.

#### Scenario: The marker and a live Render scale change
- **WHEN** a page with the marker changes Render scale while the session runs
- **THEN** the new layer reports `ignoreDepthValues` true and the draw path `direct-multisampled`
