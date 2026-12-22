## Why

An app's Debug settings called its chosen presets Layouts, while the Debug page and the app's overlay toolbar call them Presets. The overlay's Preset list in a running app also offered every preset in the library, so with only Performance checked the app still offered Cameras and System.

In the running app, switching presets and showing or hiding the overlay cut from one state to the next. Opacity faded the cards but not the toolbar, and at low Opacity the grey labels became hard to read over the scene.

On the Hands Layers tab, a skeleton layer card put its reorder grip on a row of its own above the title. A Debug widget keeps its grip on the title's row, and its title is set in a smaller uppercase style.

## What Changes

- The app's Debug field and its messages say Presets instead of Layouts. Saved settings keep their keys.
- The overlay's Preset list in a running app offers only the presets the run shows: the ones it started with, or the ones the panel chose for it while it runs. Reading any other preset is refused.
- Showing and hiding the overlay with the shortcut fades it in and out. Choosing another preset in the app fades the old cards out and the new ones in, under the same toolbar. With reduced motion each change is immediate.
- Opacity sets the toolbar's background and outline as it sets the cards'. Below 50 percent the overlay's text moves toward white, and at 0 all of it is white. State colors, such as a slow frame rate in red, stay.
- A Hands layer card keeps its title, grip, color, switch and remove action on one row, with the grip at the card's center. Its title uses the Debug widget title style and ends with an ellipsis when it does not fit.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: The app's Debug field reads Presets. The running overlay's Preset list offers the run's presets only. Overlay changes fade. Opacity covers the toolbar and keeps text readable.
- `hands-module`: Layer card headers keep everything on one row with a Debug widget title.

## Impact

People notice the new label, the shorter Preset list in the running app, the fades, the toolbar and text following Opacity, and the one-row layer cards. Saved Run settings, presets and packages are unchanged. A packaged app's overlay offers its frozen preset as before, because it has no panel to list presets.
