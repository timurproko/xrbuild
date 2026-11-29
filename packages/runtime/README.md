# App runtime

A standalone source package for three.js apps. Vite compiles its TypeScript and optional JSX entries; no host, repository checkout or environment variable is needed for browser emulation.

```js
import { createApp } from '@app/runtime';
import { mountApp, useRuntime, useFrame } from '@app/runtime/react';
import { Button } from '@app/runtime/ui';
```

React controls live at `@app/runtime/ui/react`. The runtime owns the renderer, cameras, frame clock, input and immersive session; React mounts components into that existing scene. `useRuntime()` returns the managed app, whose `runtime` property exposes the lower-level engine. Install `three`; React consumers also install React 19, React DOM and Fiber 9.

For an offline source distribution, copy this complete directory into the app as `runtime/` and declare `"@app/runtime": "file:./runtime"`. Install dependencies and run the app's ordinary Vite dev/build scripts. No imports leave this package. The panel supplies the same package in its managed dependency snapshot.
