## Why

A slow host-status read from the old panel can hold an Update's warm handoff long after the replacement is ready.

## What changes

- Hold and replay unfinished old-panel host-status reads at the handoff so those read-only checks cannot delay it.
- Keep revision reads, workspace continuation checks and the full application component readiness check in their existing activation order.

## Capabilities

### Modified capabilities
- `control-panel`: Warm handoff holds and replays unfinished host-status reads without weakening exclusive ownership.

## Impact

The panel front and warm-handoff request handling change. There are no new dependencies or panel UI changes. Extension visibility is separate work.
