# assets

The app's own files: models, textures, HDRIs, sounds and fonts, in any folders you like (`models/`, `textures/`,
`hdri/`, `sounds/`, `fonts/`). The dev server serves this folder and the build ships it as `assets/` beside
`index.html`, so the same URL works in the dev server, the browser build and the desktop and headset packages:

```ts
import { assetUrl } from '@app/runtime';
const url = assetUrl('models/robot.glb'); // assets/models/robot.glb
```

Markdown notes like this one and hidden files stay out of the build. Keep only files you may distribute.

This showcase looks for an optional `models/hand.glb`: a skinned hand with one clip per gesture (press, wipe, grab,
rotate, pinch, or names like Click, Touch, Grab, Rotate; see the UI Kit README's GestureHand). It is not part of the
repository; without it the guide bar shows its line icons.
