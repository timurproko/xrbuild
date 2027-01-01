## Why

The Headset Run presets menu shows Default, Left-handed mirror and Trigger only, but Save preset leaves them out of Save to. A person cannot save the current settings over Default without inventing another name.

## What changes

- Save to lists the same named presets as the menu, in the same order, alongside New preset….
- Saving over a shipped Run preset writes a workspace version at the same name and position. Its row menu can restore the shipped preset without removing the row.
- Applying a preset copies the effective saved values to the app, as before; no shipped files or other apps' working copies are edited by saving or restoring a library entry.

## Capabilities

### Modified Capabilities

- `controller-mappings`: Shipped Headset Run presets accept recoverable workspace overrides.
- `control-panel`: Save to mirrors the order of the named Run preset rows.

## Impact

Shared preset controls, the portable Run store, Headset Run help and focused browser coverage. Browser and Desktop share the Run store but have no shipped presets. Hands lists its named workspace presets and Debug already saves over its listed presets; their storage and reset policies stay unchanged.
