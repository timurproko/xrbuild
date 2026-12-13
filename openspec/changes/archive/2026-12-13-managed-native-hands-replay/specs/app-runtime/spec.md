# App runtime delta

## ADDED Requirements

### Requirement: Automatic managed hands adapter binding

The runtime SHALL bind managed hands only to an authorized current document with matching native support and enabled hand policy. It SHALL reuse its existing hand ingress, processing, interaction and mesh seams, fence live observations during ownership, and support control/cancellation without rendering. Teardown or failed cleanup SHALL end replay muting within the shared wall deadline. Older/unmanaged peers and standalone Hands SHALL retain ordinary behavior.

#### Scenario: Current app with hands enabled
- **WHEN** a managed app has an initialized native hand pipeline and a matching implemented backend
- **THEN** its consumer advertises the hands raw route with core-owned enabled policy and applied ordered acknowledgements
- **AND** replay observations enter the same processing path and visible-capture contact barrier as the existing hand pipeline

#### Scenario: App rendering is paused or lane is lost
- **WHEN** an authorized release or kind-loss cleanup reaches a paused app, or its receipt/caller is lost
- **THEN** cleanup does not wait for a render tick, stale callbacks cannot reassert ownership, and replay muting ends by the shared deadline without activating held gestures

#### Scenario: Ordinary mouse or standalone Hands runs alongside the change
- **WHEN** an app uses mouse replay or the standalone Hands module uses its existing replay protocol
- **THEN** their existing packets, processing, clocks, cancellation and support behavior remain unchanged by managed hands registration
