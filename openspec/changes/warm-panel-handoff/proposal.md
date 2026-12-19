## Why

A panel restart currently removes the server while a replacement starts, leaving pages waiting even though the previous process could continue serving.

## What changes

- Keep a loopback front on the public panel port and prepare a replacement without creating exclusive services.
- Drain admitted requests, release the old worker's services, and activate the replacement before routing resumes.
- Retain the old worker and report a preparation error if the replacement cannot prepare.
- Measure the switch gap in the Rebuild benchmark and preserve shortcut, snapshot and Quit behavior.

## Capabilities

### Modified capabilities
- `control-panel`: Restart uses a warm handoff while preserving the existing quiet page and busy-work protections.

## Impact

The panel launcher, HTTP and WebSocket routing, plugin-service shutdown, development snapshot lifecycle, restart status, and development documentation change. No new external dependency is added.
