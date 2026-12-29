## Why

Hands and Controllers in Input are locked while a Headset app runs, so trying one input, or putting the other away, means stopping and restarting the Run.

## What changes

- Change Input (Hands, Controllers) while a Headset Run plays, for that run only.
- A Headset Run always asks the session for hand tracking as an optional feature, stamps the WebXR hand policy, prepares hand correction and attaches controllers, then gates hands and controllers from the live Input value.
- Build and Publish keep requesting only what the saved Input asks.

## Capabilities

### Modified capabilities
- `platform-targets`: Headset Input is live in a Run.
- `controller-input`: the page gates hands and controllers from the live value without a new session.

## Impact

Headset Run declaration, the Run page's Input field, the panel's run-settings request and scoped read, the Run's page stamp, and the runtime's session request and input gating.
