# @app/runtime/react (new, opt-in)

React 19.3.1 and React Three Fiber 9.8.2 components **through the SDK**. This package is optional:
existing vanilla SDK apps and imperative UI Kit imports do not need React. UI Kit, Launcher and new template apps use this bridge and expose side-effect-free component entries; see [app-to-app composition](../../docs/app-components.md).

## New mount API

```tsx
import { mountApp } from '@app/runtime/react';

const mount = mountApp(document.body, <MyScene />, {
  camera: { position: [0, 0, 6] },
});
await mount.ready;
// Component-only HMR can update the existing tree:
mount.update(<MyScene />);
// Before replacing bootstrap, await the old mount's teardown:
await mount.dispose();
```

`mountApp(container, children, options)` returns an `XrbAppMount`: `app` (the SDK runtime),
`ready`, `update(children)`, and `dispose(): Promise<void>`. It creates/owns the SDK renderer,
runtime and canvas by default. All normal `XrbAppOptions` except setup/frame are accepted;
`autoStart:false` lets the caller start `mount.app` after readiness. A supplied `app` is **borrowed**:
it must be stopped, alive and unattached. Detaching stops it but never disposes its renderer/context;
the owner can explicitly restart it. With a supplied app, its existing scene/camera/SDK options remain authoritative.
Do not attach twice or mount into an application component body.

`ready` waits for configuration and component commit; failures roll back. `dispose` stops frames
immediately, retires pending setup, cleans up React effects/root, then releases owned SDK resources,
renderer/context and canvas (borrowed contexts are never lost). Repeated disposal returns the same promise. Wait for it before replacing a
bootstrap or borrowing the same runtime again. A `StrictMode` wrapper may safely replay component
effects without creating a second SDK runtime. Components must clean up their own external controls,
subscriptions and resources. Fiber disposes declaratively created geometry/materials; external
`primitive` resources remain caller-owned. Persisted pagehide means suspension, not final teardown.

## Frame and rendering ownership

The root uses `createRoot`/`extend`, never `Canvas`. Only the SDK owns `setAnimationLoop`, the scene,
managed camera, output sizing/DPR, stereo eye views, WebXR session and final `runtime.render()` submission.
Fiber size/viewport metadata mirrors the SDK's per-eye dimensions and scene-unit frustum, including
orthographic projection/zoom; it does not apply Fiber's default pixel-sized orthographic frustum.
A component phase runs after fresh SDK hand sampling and before interaction and drawing. Fiber
`useFrame` runs once per SDK frame, not once per eye; its elapsed seconds and delta are SDK-derived
(first/restarted delta is zero). XR frames use the same path. The icon fast path remains SDK-owned.
Legacy SDK frame ordering is unchanged when no component phase is attached.

The bridge suppresses Fiber's default draw and guards renderer size/DPR/render/disposal, colour defaults
and XR callbacks. Fiber's `state.gl` is an observation facade around the **same** renderer, not a second
renderer. Do not use Canvas event managers, render-taking effect composers, camera replacement,
`setSize`/`setDpr`/`setFrameloop`, Fiber XR helpers or raw drawing in components. SDK managed projection
and SDK per-eye sizing are authoritative. Use the SDK context for access to the actual renderer.

## New hooks and event types

- `useRuntime()` returns the SDK app, including `app.runtime`, the real `renderer`, `scene` and stable `camera`.
- `useFrame(callback)` receives `XrbAppFrame` once per SDK frame, after fresh hands and before picking/drawing. Animate object refs here; React state commits are scheduled normally.
- `useHands()` returns stable frame-readable getters `current` (processed SDK hands) and `scene` (scene-space hands). Read inside a frame callback; it does not rerender React per joint. Use existing `runtime.on` for discrete gesture subscriptions and clean up the returned unsubscribe function.
- `usePointer(objectRef, handlers, options?)` registers a mesh or recursive group after commit. It retains registration across handler updates and unregisters on removal. Do not register the same object twice.
- `useTarget(targetOrFactory, handler)` owns one existing SDK poke/pinch/grab/volume target registration for its effect lifetime. A factory runs after refs are attached; memoize its identity with `useCallback`. Targets cannot already have another owner. Cleanup releases held capture with `removed` before unsubscribing; handler changes do not cancel capture.

All hooks require the bridge context. `ComponentPointerHandlers` supports `onPointerOver`,
`onPointerOut`, `onPointerMove`, `onPointerDown`, `onPointerUp`, `onPointerCancel`, `onClick` and
`onPointerMissed`. Nearest visible registered mesh wins; hit handlers bubble through registered
ancestors until `stopPropagation()`. A click miss calls registered miss handlers. Only SDK pointer
and click events are consumed, never compatibility mouse duplicates. Physical target capture wins;
emulated-hand echoes and cancelled/retired gestures cannot activate mesh handlers. Legacy DOM events
for OrbitControls are unchanged. Existing SDK Mouse/Hand-pointer policies apply independently:
Mouse-off excludes unmarked native input but still delivers SDK-provenance hand-pointer events when
hand emulation is enabled. Hand events use whole-panel coordinates and the centre-viewer ray in stereo;
native Mouse events retain the selected-eye half-canvas rays, except on a display whose window shows the whole
panel, where they use whole-panel coordinates and the centre-viewer ray too. Neither hand delivery nor observation
re-enables Mouse targets, the Mouse cursor or native pointer capture when Mouse is off.

`ComponentPointerEvent` has `type`, hit `object`, receiving `eventObject`, world `point`, SDK `ray`,
`nativeEvent`, `handId` (null for a real mouse), and `stopPropagation()`. This is **not** Fiber's full
DOM event protocol: no independent raycaster, intersection list, wheel/double-click/context-menu
handlers or Fiber pointer-capture API. Use physical targets for capture-aware spatial controls.
`ComponentPointerOptions` optionally accepts `{ camera: app.camera }` for a compatibility migration
that must preserve an older app's whole-canvas camera ray instead of SDK per-eye rays. Hello Cube uses
this explicitly to remain functionally identical, including its historical stereo selection. New controls
should omit it. Both policies are computed and picked inside the SDK and respect capture/cancellation.

The corresponding new low-level SDK surface is `runtime.componentPointer.add(object, handlers, options?)`, returning
an unregister function; `clear()` retires all registrations. Most apps should use the hooks.

```tsx
import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame, usePointer } from '@app/runtime/react';

function Cube() {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ timeMs }) => { mesh.current!.rotation.y = timeMs / 1000; });
  usePointer(mesh, { onClick: () => console.log('selected'), onPointerMissed: () => console.log('miss') });
  return <mesh ref={mesh}><boxGeometry /><meshStandardMaterial color="#f08a24" /></mesh>;
}
```

## Standalone dependencies

Import `@app/runtime/react` from the same standalone dependency as the SDK and controls. No core path,
Vite alias or filesystem allowlist is needed. React apps install the pinned React, React DOM, Fiber and
three.js versions with `@vitejs/plugin-react`, and dedupe `three`, `react`, `react-dom` and `@react-three/fiber`.
Vanilla apps do not need the optional React dependencies. `@xr-build/react` is a deprecated core alias.

This is a component layer, not another runtime. No themes, settings tab, editor or runtime module sharing
is included. Components can accept props and be wrapped in ordinary providers as later features arrive.

## Focused checks

```text
pnpm check:types
pnpm --filter @app/runtime test
pnpm --filter @xr-build/react test
```
