import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { assetUrl, connectComponentSettings } from '@app/runtime';
import { setGestureHandModel } from '@app/runtime/ui';
import { UiKitScene } from './scene.tsx';
import createIcon from './icon.ts';

await import.meta.hot?.data.teardown;
const lifetime = new AbortController();
// The theme chosen in the panel's Settings tab, live while the app runs (the same path Launcher uses).
const settings = await connectComponentSettings(import.meta.env.VITE_APP_COMPONENTS ?? {}, { signal: lifetime.signal });
// Development preview only: `?theme=glass` (and `&accent=ff6a3d` for Accent) overrides Settings in a browser.
const previewTheme = import.meta.env.DEV ? new URLSearchParams(location.search).get('theme') : null;
const previewAccent = import.meta.env.DEV ? new URLSearchParams(location.search).get('accent') : null;
const preview = <T extends object>(props: T): T => ({ ...props, ...(previewTheme ? { theme: previewTheme } : {}), ...(previewAccent ? { accentColor: `#${previewAccent.replace('#', '')}` } : {}) });
// The guide bar's animated hand: a skinned glTF with one clip per gesture, dropped into assets/models/hand.glb (not part
// of this repository). Without it the bar shows its line icons; `optional` keeps the missing file to an info line.
setGestureHandModel(assetUrl('models/hand.glb'), { optional: true });
let Scene = UiKitScene;
const mount = mountApp(document.body, <Scene {...preview(settings.props)} />, {
  camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
  runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false, icon: { create: createIcon } },
});
const offSettings = settings.subscribe(props => mount.update(<Scene {...preview(props)} />));
let stableFrames = 0;
const off = mount.app.onComponentFrame(() => {
  if (!document.body.classList.contains('ready') && ++stableFrames >= 3) document.body.classList.add('ready');
});
export function dispose() {
  lifetime.abort(); offSettings(); settings.dispose();
  off(); window.removeEventListener('pagehide', onPageHide); return mount.dispose();
}
function onPageHide(event: PageTransitionEvent) { if (!event.persisted) void dispose(); }
window.addEventListener('pagehide', onPageHide);
if (import.meta.hot) {
  import.meta.hot.accept('./scene.tsx', module => { if (module) { Scene = module.UiKitScene; mount.update(<Scene {...preview(settings.props)} />); } });
  import.meta.hot.dispose(data => { data.teardown = dispose(); });
}
await mount.ready;
