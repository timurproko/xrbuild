## ADDED Requirements

### Requirement: A headset session takes a new Render scale and Anti-aliasing without ending

During an immersive WebXR session, a change of Render scale, or of Anti-aliasing that changes multisampling, SHALL give the same session a new layer made with the new scale and multisampling, on the projection layer and the base layer paths. The session, its reference space and Foveation SHALL stay, the old layer and its buffers SHALL be released, and the app SHALL NOT receive another session start.

#### Scenario: Render scale changes while the session runs
- **GIVEN** a headset session drawing at Render scale 100%
- **WHEN** Render scale becomes 150%
- **THEN** the next frames draw to a layer 1.5 times as wide and as high in the same session, and the session does not end

#### Scenario: Anti-aliasing changes while the session runs
- **WHEN** Anti-aliasing changes from Auto to Off and later to On
- **THEN** the layer made for Off draws without multisampling and the layer made for On draws with 4 samples per pixel

#### Scenario: What a new layer keeps
- **WHEN** the session's layer is made again
- **THEN** the reference space and the Foveation stay as they were, the app's session start listeners do not run again, and the old projection layer is destroyed

#### Scenario: Changes arrive while a layer is being made
- **WHEN** several Render changes arrive before a new layer is ready
- **THEN** the runtime makes one more layer with the latest values

#### Scenario: The readback after a change
- **WHEN** the session reports what it draws with after a change
- **THEN** it reports only once the new layer has drawn, with the layer's scale and whether the layer multisamples

#### Scenario: The session ends after a change
- **WHEN** a session whose layer was made again ends
- **THEN** the page draws to its canvas again at the current Render scale
