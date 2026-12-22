## Why

The running app's debug overlay always draws its toolbar at the top of the app's output. There is no way to move it, so on an app whose own controls or content sit at the top, the toolbar covers them. The request is one Bar position choice, Top or Bottom, on the Debug page that applies to every app that shows the overlay.

## What Changes

- The Debug page's Overlay tab offers **Bar position**, Top or Bottom, after Position. It is saved with the other shared overlay options, so every app's preset uses it.
- With Bottom, the running overlay draws its toolbar 8 px above the bottom edge of the output, in 2D and in each 3D eye, including the toolbar copies a woven display shows.
- A bottom toolbar opens its Preset, Position and Size lists upward. Cards placed at the bottom sit above the toolbar, and cards placed at the top reach the top edge.
- Overlay options saved before Bar position existed read as Top. Presets and package configs refuse an edge other than Top or Bottom, and packages keep the edge they were built with.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: The overlay toolbar sits at the shared Bar position's edge, Top or Bottom.

## Impact

People notice a new Bar position dropdown on the Debug page's Overlay tab and, when they choose Bottom, the toolbar at the bottom of every app's output from its next start. Existing workspaces and packages keep the toolbar at the top until Bottom is chosen. The running toolbar's own controls are unchanged.
