# Design

## Build's platform is the build target

The app's manifest already records what Build makes (`target` and `platform`). Build now reads that alone. `buildChoice(manifest)` is the manifest's platform on the Build side of its slot (a Browser-style target is read as Station), and `buildPlatform` is the Run platform whose saved record it packages: any host target is Desktop, a WebXR target is Browser or Headset. The Run platform stays the separate saved slot file.

## One admission per surface

`readRunIntent` takes a surface. Run reads the saved slot; Build reads `buildPlatform(manifest)`. The receipt digest includes the surface and, for Build, the build choice instead of the slot revision, so choosing the Run platform does not make a Build receipt stale and a change of build target does. Build and Export admit with the Build receipt; Run, Preview and Publish admit with the Run receipt. Edits already name their platform; they also name a `surface` so the Debug overlay rules read the matching view.

## Two stores in the page

The page keeps a second Run settings store for Build, read from `portable-run/build`. The lower Settings card, its edits and its presets menu use the store of the tab shown; Build and Export send the Build store's receipt; Run starts send Run's.

## A press owns one surface

A Run press saves the slot; a Build press saves the manifest and no slot, and its failure puts back no slot. The write queue keeps only the newest choice, so a press on the other surface waits for the pending write to land first.
