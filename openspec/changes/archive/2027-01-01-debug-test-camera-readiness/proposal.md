## Why

Slow photo and Hands library reads can leave the header camera disabled during a running headset test. The Debug specification also cites Hand appearance as a question asked before launch, but that test now opens its app before its first question.

## What Changes

- Read photo capture eligibility independently of the photo library and Hands state.
- Show a newly saved photo immediately without an older list replacing it.
- Replace the outdated Hand appearance example with the app preparation stage, when no app is running yet.

## Capabilities

### Modified Capabilities

- `debug-module`: Correct the example of when the camera waits for a test app.

## Impact

The shared camera and Recordings drawer use the existing layout. Debug Tests keep their question open during capture and copying.
