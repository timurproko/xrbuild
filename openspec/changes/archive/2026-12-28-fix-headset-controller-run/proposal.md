## Why

Headset Run cannot load the verified controller models, and its hit dot appears flattened and obscured at oblique angles.

## What changes

- Serve verified controller assets from run-owned temporary storage for controller-enabled Headset Run in built and dev modes.
- Face the existing hit dot toward each eye and draw it above scene depth.

## Capabilities

### Modified capabilities
- `controller-models`: Headset Run serves staged assets independently of the selected model mode.
- `controller-input`: the hit dot faces the viewer and is not occluded by scene depth.

## Impact

Headset preview staging, Vite and built preview routing, and the runtime controller overlay change. Package output and settings do not change.
