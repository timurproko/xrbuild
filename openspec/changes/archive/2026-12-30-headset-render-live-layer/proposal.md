# Proposal

## Why

While a Headset app runs, its Render tab locks Anti-aliasing and Render scale, so comparing them on the headset needs a Stop and a new Run each time. Foveation already changes the running app. WebXR lets an open session take a new drawing layer at its next frame, so both values can change the run too.

## What Changes

- The runtime gives a running headset session a new layer made with the new Render scale and multisampling, on the projection layer and base layer paths, keeping the session, its reference space and Foveation, and releasing the old layer.
- The headset page reports a layer only after it has drawn, with the scale and multisampling it was made with.
- The Render tab keeps Anti-aliasing and Render scale enabled during a Headset run. A change applies to that run only, and the changed control alone shows Refreshing until the headset reports the new layer.
- The Headset Render variants check gains a last part that changes Anti-aliasing and Render scale while one copy runs and logs each layer the page reports.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-runtime`: a headset session takes a new Render scale and Anti-aliasing without ending.
- `control-panel`: Headset Render changes the running app.
- `pc-checks`: the headset Render check changes Anti-aliasing and Render scale while one copy runs.

## Impact

The runtime's WebXR session code and its XR readback, the panel's Headset Render model and save path, the PC check engine and its parts, and their tests.
