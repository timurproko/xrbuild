## 1. Skin held meshes per bone

- [x] 1.1 Derive per-vertex weights once per fit from the fit's skeleton and vertices
- [x] 1.2 Build one transform per bone each frame from the fit's skeleton to the current one and blend the vertices, keeping the palm as today
- [x] 1.3 Cover it with tests that bend a finger after the fit and check the fingertip vertex follows

## 2. Prove it on a recording

- [x] 2.1 Replay the rig recording through the app's hand code and the SOMA fitter, with and without the Smoothing layer, and record the largest gap to a fit of the shown frame before and after
