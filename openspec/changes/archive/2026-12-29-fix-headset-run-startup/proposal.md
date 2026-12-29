## Why

A connected headset can stay dark while the panel says Launching. An Android launch reply is not proof that the browser reached the app, and the browser fallback can wait indefinitely when the page never checks in.

## What changes

- Bound the browser's wait for the local app to start, including when it follows an automatic launch attempt.
- End failed attempts through owned-run cleanup and show the failed stage with a Retry action in the Run card.
- Log each observed launch stage and the stage at which an attempt ends.
- Preserve automatic launch, manual Enter once the page loads, and the existing rules for headset wake and connection status.

## Capabilities

### Modified Capabilities

- `platform-targets`: Conclude Headset Run startup when the browser does not report a usable app page.

## Impact

Control panel launch readiness, Run status notices, and Headset Run regression coverage. No new setup, permissions, device commands, or packaging changes.
