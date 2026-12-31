import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';
import { DEFAULT_POINTER_LOOK } from '../../src/pointer-look.ts';
import { PixelLayer, PixelSession } from './pixel-session.ts';

export default async function liveModeEntry(scenario: 'unsupported' | 'denied' | 'nonalpha' | 'optout' | 'published') {
  const requests: string[] = [], reports: string[] = [];
  const sessions: PixelSession[] = [];
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: PixelLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: {
    isSessionSupported: async (mode: string) => scenario !== 'unsupported' || mode === 'immersive-vr',
    requestSession: async (mode: string) => {
      requests.push(mode);
      if (scenario === 'denied' && mode === 'immersive-ar') throw new DOMException('Denied', 'NotAllowedError');
      const session = new PixelSession();
      Object.assign(session, { environmentBlendMode: mode === 'immersive-ar' && scenario !== 'nonalpha' ? 'alpha-blend' : 'opaque' });
      sessions.push(session);
      return session;
    },
  }, configurable: true });
  Object.assign(globalThis, { __APP_HAND_POLICY__: 'webxr', __APP_XR_INPUTS__: { hands: false, controllers: false, live: scenario !== 'published', mode: scenario === 'unsupported' ? 'mr' : 'vr' } });
  const originalFetch = globalThis.fetch;
  let loaded!: () => void;
  const loadedReport = new Promise<void>(resolve => { loaded = resolve; });
  globalThis.fetch = async (target, options) => {
    const url = new URL(String(target));
    if (url.pathname === '/api/headset/frame') { const stage = JSON.parse(String(options?.body)).stage; reports.push(stage); if (stage === 'loaded') loaded(); return new Response(null, { status: 204 }); }
    if (url.pathname === '/api/headset-pointer') return Response.json({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK });
    return originalFetch(target, options);
  };
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  Object.defineProperty(renderer.getContext(), 'makeXRCompatible', { value: async () => {} });
  const app = createApp(renderer, { handVisual: false, runtime: { mouse: false, xr: { button: false, ...(scenario === 'optout' ? { passthroughBackground: false } : {}) } } });
  try {
    if (scenario !== 'published') await loadedReport;
    for (let turn = 0; turn < 100; turn++) {
      const button = document.querySelector('button');
      if (app.runtime.xrMode && (scenario === 'published' || button && button.style.display !== 'none')) break;
      await Promise.resolve();
    }
    const selected = app.runtime.xrMode;
    try { await app.runtime.enterXR(); } catch (error) { if (scenario !== 'denied' || !(error instanceof DOMException) || error.name !== 'NotAllowedError') throw error; }
    const beforeRecovery = [...requests];
    const recoveryButton = [...document.querySelectorAll('button')].map(button => button.textContent).includes('Enter VR');
    if (scenario === 'denied' || scenario === 'nonalpha') await app.runtime.enterXR();
    return { selected, beforeRecovery, requests, recoveryButton, currentMode: app.runtime.xrMode, presenting: app.runtime.presenting, sessions: sessions.length, reports };
  } finally {
    await app.runtime.exitXR(); app.dispose(); renderer.dispose(); globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, '__APP_HAND_POLICY__'); Reflect.deleteProperty(globalThis, '__APP_XR_INPUTS__');
  }
}
