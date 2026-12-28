## MODIFIED Requirements

### Requirement: Apps may use AI during a run from XR Build

`@app/runtime` SHALL offer `ai.available()`, `ai.chat()` and `ai.image()`, reaching the panel over an admitted run link. A page with neither a managed run link nor delivered relay metadata SHALL report AI unavailable with a reason.

#### Scenario: Outside a managed run
- **WHEN** a page without the run link or relay metadata asks `ai.available()`
- **THEN** it answers false with a reason and no request is made

### Requirement: Each app's AI use is off by default and limited

AI enablement, key storage, provider, key, model, tokens per call and calls per minute SHALL be kept on this PC outside presets, manifests and packages, with AI off by default. The panel SHALL refuse calls over the limits, cancel calls when the run stops and count usage without keeping prompts.

#### Scenario: Allow AI off
- **WHEN** an app calls `ai.chat()` while AI is off
- **THEN** the call is refused and no provider is contacted

#### Scenario: Run stops during a call
- **WHEN** the run stops while a call is running
- **THEN** the provider call is cancelled

### Requirement: Packaged apps and published pages use AI through the relay

An eligible delivery with AI on SHALL carry only the relay address and app id for AI routing. The runtime SHALL call the relay with a device key that cannot be exported. A delivery without a relay route, including an app configured with a This PC key, SHALL report AI unavailable rather than sending credentials or falling back to another key.

#### Scenario: Waiting device
- **WHEN** a published page's device has not been allowed
- **THEN** `ai.available()` answers false and shows the code to match

## ADDED Requirements

### Requirement: Immersive panel cropping retains the panel interior

An immersive run using panel cropping SHALL retain geometry inside the finite panel window and clip geometry outside its edges. The crop SHALL follow the panel's position and orientation.

#### Scenario: A scene crosses the panel edge
- **WHEN** a drawing crosses a moved or rotated panel edge with cropping enabled
- **THEN** pixels inside the panel remain visible and exterior pixels are discarded
