## Why

The Debug tab of an app's Run settings block had two switches that Run presets did not save: Overlay was kept for the app on
this computer, and Close button in the app's own settings. Switching either did not show Custom, Save preset did not keep
them and choosing a preset did not bring them back, unlike every other setting of the block's tabs. Nothing stopped a new
setting of these tabs from being left out the same way.

## What Changes

- Debug > Overlay and Debug > Close button become Desktop Run values. A change shows Custom, Save preset keeps them, choosing
  a preset applies them and Reset to defaults clears them. Run, Build, Publish and Export use the values shown.
- Values and presets that hold neither, such as those saved before, use the app's own: the Overlay this computer kept for the
  app, and the Close button of its `app.json` or a bundled app's personal choice. Nothing is rewritten, so no app or preset
  changes what it shows.
- An Overlay still needs a Debug preset: a stored On shows nothing while no chosen layout exists, and an edit that leaves no
  layout writes it Off.
- While the app runs, the Overlay switch still changes that run only, and Close button stays locked.
- Output already followed presets, but a screen first chosen after the page listed the screens read as not available and
  blocked Start until the list was read again. The page now reads the list again for a screen it does not know, and shows
  the screen by its name meanwhile.
- A test lists every control of the block's tabs on Desktop, Browser and Headset, from their sources and the Run
  declarations, and fails for one that the Run values cannot hold.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Run presets cover every setting of the Run settings tabs, including the Debug Overlay and Close button.

## Impact

The portable Run values codec and types, the Run settings API's overlay route (now a write of the working copy), the Run
snapshot, the manifest projection, the page's Close button and Overlay saves, the page's screen list, and docs/debug.md. The overlay route and the
app-local document stay for apps saved before.
