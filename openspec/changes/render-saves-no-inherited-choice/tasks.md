## 1. Render saves no inherited choice while no app runs

- [x] 1.1 Work out the saved Render group after a field edit with `patchSavedRender`, over the app's own choices unless the group names a preset, sharing the comparison `patchRenderIntent` uses.
- [x] 1.2 Save every Render field edit while no app runs through it, passing the app's own manifest.
- [x] 1.3 Cover every field, the app's own `app.json` choice, a saved preset and Default in the rendering settings unit test and a new Render browser test.
- [x] 1.4 Say in the rendering guide that picking the inherited value follows it again for every field.
