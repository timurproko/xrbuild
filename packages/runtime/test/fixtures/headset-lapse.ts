import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';
import { DEFAULT_POINTER_LOOK } from '../../src/pointer-look.ts';
import { PixelLayer, PixelSession } from './pixel-session.ts';

/** A runtime page in the automatic Headset entry with a stand-in WebXR that draws; the test plays the panel and the link. */
export async function headsetLapse() {
  const requests: string[] = [], sessions: PixelSession[] = [];
  // Meta's browser may refuse an immersive session that no person asked for; `refuse` stands in for that refusal.
  let refuse = false;
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: PixelLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: {
    isSessionSupported: async () => true,
    requestSession: async (mode: string) => {
      requests.push(mode);
      if (refuse) throw new DOMException('A person must ask for this', 'SecurityError');
      const session = new PixelSession();
      Object.assign(session, { environmentBlendMode: 'alpha-blend' });
      sessions.push(session);
      return session;
    },
  }, configurable: true });
  Object.assign(globalThis, { __APP_HAND_POLICY__: 'webxr', __APP_XR_INPUTS__: { hands: false, controllers: false, live: true, mode: 'mr' } });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (target, options) => {
    if (new URL(String(target), location.href).pathname === '/api/headset-pointer') return Response.json({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK });
    return originalFetch(target, options);
  };
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  document.body.append(renderer.domElement);
  Object.defineProperty(renderer.getContext(), 'makeXRCompatible', { value: async () => {} });
  const app = createApp(renderer, { handVisual: false, runtime: { mouse: false, xr: { button: false } } });
  const timer = setInterval(() => sessions.at(-1)?.frame(), 40);
  return {
    requests: () => [...requests],
    presenting: () => app.runtime.presenting,
    refuse: (value: boolean) => { refuse = value; },
    buttons: () => [...document.querySelectorAll('button')].filter(button => button.style.display !== 'none').map(button => button.textContent),
    press: () => { [...document.querySelectorAll('button')].find(button => button.textContent === 'Enter')?.click(); },
    close: async () => { clearInterval(timer); await app.runtime.exitXR(); app.dispose(); renderer.dispose(); globalThis.fetch = originalFetch; },
  };
}
