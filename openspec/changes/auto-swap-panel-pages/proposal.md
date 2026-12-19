## Why

Development browser-file changes are served fresh without restarting the panel, but currently require a full server restart to load them.

## What changes

- Swap the page automatically once interaction is idle, preserving the view and showing the existing reload label.
- Keep stylesheet replacement and server-code restart behavior distinct.

## Capabilities

### Modified capabilities
- `control-panel`: Development browser assets update open pages without restarting the server.

## Impact

Development panel browser reload, control-panel browser tests and development documentation.
