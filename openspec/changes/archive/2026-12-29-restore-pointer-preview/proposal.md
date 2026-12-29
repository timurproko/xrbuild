## Why

The Pointer preview crops a large controller model instead of showing the whole pointing example. The Controllers tab confines its mapping to half the available space, and each Pointer save redraws unrelated controls.

## What Changes

- Restore the transparent, illustrated Pointer preview and the equal-width settings and preview columns.
- Keep Controller models, Hand ray and the shared ray and dot settings in one Pointer tab.
- Restore the full-width Controllers mapping with bindings on the left and the controller drawing on the right.
- Keep unrelated controls mounted and editable during a Pointer save.

## Capabilities

### Modified Capabilities

- `headset-pointer`: Change the panel’s layout, preview and save feedback without altering headset rendering or stored settings.

## Impact

Control Panel Runtime settings and their browser coverage. No manifest migration, headset runtime or packaging changes.
