# Proposal

## Why

When the shortcut's port already holds an XR Build panel from another core or workspace, the shortcut starts a second panel, that panel decides the existing one is "already running" and exits with code 0, and the startup page shows "XR Build exited before it was ready (code 0)" with a Retry that repeats the same failure. The person gets an error they cannot act on.

## What Changes

- An idle XR Build panel of another core or workspace on the port is closed cleanly and this shortcut's panel starts, with a "Closing the other XR Build" progress step and no question.
- When closing would stop something (a busy panel, or another program on the port), startup asks first with Keep it running and Stop and switch.
- A panel still holding the port 30 s after its quit is closed so startup can continue.
- The panel's own single-instance check compares the core as well, so it can no longer exit "already running" for a panel the shortcut does not accept.

## Capabilities

### Modified Capabilities

- `control-panel`: shortcut startup frees a port held by another XR Build panel or another program.

## Impact

- `tools/panel-bootstrap/`: runtime.mjs (port holder probe), bootstrap.mjs (closing and confirm states, quit and stop actions), ui/startup.js, ui/pages/index.html.
- `packages/control-panel/src/server.ts`: `launch()` compares the running core.
- Tests: `tools/panel-bootstrap/test/coordinator.test.mjs`, `tools/panel-bootstrap/test/runtime.test.mjs`, `tools/panel-bootstrap/test/browser.test.mjs`, `packages/control-panel/test/server.test.ts`.
