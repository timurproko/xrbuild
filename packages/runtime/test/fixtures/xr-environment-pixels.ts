import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';
import { DEFAULT_POINTER_LOOK } from '../../src/pointer-look.ts';
import { PixelLayer, PixelSession } from './pixel-session.ts';

type Scenario = 'vr' | 'mr' | 'optout' | 'native-vr' | 'mr-fallback' | 'app-background' | 'textured-background' | 'stamped' | 'mr-look';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CLEAR = '#162b40';

/**
 * A Headset VR page in a real browser with a stand-in WebXR session: Three draws both eyes into a real WebGL2 framebuffer and
 * the fixture reads the pixels back. The panel's answers are applied through the runtime's own entry (`applyHeadsetPointer`).
 * It reads the first drawn frame, both eyes after each pick, a pick whose lifetime ran out, the headset still the panel asks
 * for, and the first frames of a second native VR session.
 */
export default async function environmentPixels(scenario: Scenario) {
  let session = new PixelSession();
  let entries = 0;
  const arAllowed = scenario !== 'native-vr' && scenario !== 'mr-fallback';
  Object.assign(session, { environmentBlendMode: 'alpha-blend' });
  const requests: string[] = [], reports: string[] = [];
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: PixelLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: {
    isSessionSupported: async (mode: string) => arAllowed || mode === 'immersive-vr' || scenario === 'mr-fallback',
    requestSession: async (mode: string) => {
      requests.push(mode);
      if (mode === 'immersive-ar' && scenario === 'mr-fallback') throw new DOMException('Denied', 'NotAllowedError');
      // Each successful request is a new session: an ended one is never handed out again.
      if (entries++) session = new PixelSession();
      Object.assign(session, { environmentBlendMode: mode === 'immersive-ar' ? 'alpha-blend' : 'opaque' });
      return session;
    },
  }, configurable: true });
  const mode = scenario === 'mr' || scenario === 'mr-look' || scenario === 'mr-fallback' ? 'mr' : 'vr';
  Object.assign(globalThis, { __APP_HAND_POLICY__: 'webxr', __APP_XR_INPUTS__: { hands: false, controllers: false, live: true, mode, ...(scenario === 'stamped' ? { environment: { color: '#445566' } } : {}) } });
  let heldReports: Promise<void> | undefined;
  const answered: string[] = [];
  const originalFetch = globalThis.fetch;
  let loaded!: () => void;
  const loadedReport = new Promise<void>(resolve => { loaded = resolve; });
  const stills: { search: string; blob?: Blob }[] = [];
  globalThis.fetch = async (target, options) => {
    const url = new URL(target instanceof Request ? target.url : String(target), location.href);
    if (url.pathname === '/api/headset/frame') {
      const stage = JSON.parse(String(options?.body)).stage; reports.push(stage); if (stage === 'loaded') loaded();
      // An Environment report answered only when released: the synthetic answer is then an acknowledged draw report, not the host accepting an edit.
      if (stage.startsWith('environment:') && heldReports) await heldReports;
      answered.push(stage);
      return new Response(null, { status: stage === 'loaded' || stage === 'lease' ? 200 : 204 });
    }
    if (url.pathname === '/api/headset-eyes') { stills.push({ search: url.search, blob: options?.body instanceof Blob ? options.body : undefined }); return new Response(null, { status: 204 }); }
    if (url.pathname === '/api/headset-pointer') return Response.json({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK });
    return originalFetch(target, options);
  };
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  document.body.append(renderer.domElement);
  const gl = renderer.getContext();
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  renderer.setClearColor(CLEAR);
  const app = createApp(renderer, { handVisual: false, runtime: { mouse: false, xr: { button: false, ...(scenario === 'optout' ? { passthroughBackground: false } : {}) } } });
  const texture = scenario === 'textured-background' ? new THREE.DataTexture(new Uint8Array([220, 80, 20, 255]), 1, 1, THREE.RGBAFormat) : null;
  if (texture) { texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true; }
  const appBackground = scenario === 'app-background' ? new THREE.Color('#326497') : texture;
  if (appBackground) app.scene.background = appBackground;
  const read = () => {
    const data = new Uint8Array(4), previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, session.renderState.baseLayer!.framebuffer);
    const sample = (x: number) => { gl.readPixels(x, 64, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data); return Array.from(data); };
    const eyes = [sample(32), sample(160)];
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    return eyes;
  };
  let sessionCount = 1;
  const tick = () => new Promise<void>(resolve => setTimeout(resolve, 20));
  const frame = async () => { session.frame(); await tick(); };
  // A reply of the first session (the runtime's own count), as the panel's poll would deliver it.
  const ask = (n: number, color: string, remainingMs = 8000) => (app.runtime as any).xrEnvironment.reply({ environment: { requestId: uuid(n), color, remainingMs }, session: sessionCount * 2 - 1, polledAt: performance.now() });
  const askLook = (n: number, mr: { brightness: number; tint: string; strength: number }) => (app.runtime as any).xrEnvironment.reply({ environment: { requestId: uuid(n), mr, remainingMs: 8000 }, session: sessionCount * 2 - 1, polledAt: performance.now() });
  const confirmed = (n: number) => answered.includes(`environment:${uuid(n)}:ok`);
  const until = async (n: number) => { for (let i = 0; i < 200 && !confirmed(n); i++) await frame(); return confirmed(n); };
  const out: Record<string, unknown> = { scenario };
  try {
    await loadedReport;
    for (let turn = 0; turn < 100 && !(app.runtime.xrMode && (app.runtime as any).immersiveRun?.usable()); turn++) await tick();
    try { await app.runtime.enterXR(); } catch (error) { out.enterError = String(error); /* a refused session leaves the recovery offer */ }
    if (scenario === 'native-vr' || scenario === 'mr-fallback') {
      const button = document.querySelector('button') as HTMLButtonElement | null;
      out.recoveryOffered = !!button && button.style.display !== 'none';
      if (!session.renderState.baseLayer) { button?.click(); for (let i = 0; i < 100 && !session.renderState.baseLayer; i++) await tick(); }
    }
    out.requests = requests;
    // The very first drawn frame of the session: a stamped choice is already on it, nothing waits for a poll.
    session.frame();
    out.firstFrame = read();
    await tick();
    await frame();
    out.legacy = read();
    out.background = app.scene.background === appBackground;
    if (scenario === 'mr-look') {
      // Each value of the MR look, read from both eyes after the frame that confirmed it.
      const looks: Record<string, { brightness: number; tint: string; strength: number }> = {
        dim50: { brightness: 50, tint: '#ff9a4a', strength: 0 }, black: { brightness: 0, tint: '#ff9a4a', strength: 0 },
        tint50: { brightness: 100, tint: '#ff9a4a', strength: 50 }, tint100: { brightness: 100, tint: '#ff9a4a', strength: 100 },
        both: { brightness: 50, tint: '#ff9a4a', strength: 50 }, neutral: { brightness: 100, tint: '#ff9a4a', strength: 0 },
      };
      const seen: Record<string, number[][]> = {}, confirmedLooks: Record<string, boolean> = {};
      let n = 100;
      for (const [name, look] of Object.entries(looks)) { askLook(++n, look); confirmedLooks[name] = await until(n); seen[name] = read(); }
      // A Color request says nothing in MR: it neither draws nor confirms.
      ask(++n, '#112233'); for (let i = 0; i < 10; i++) await frame();
      out.looks = seen; out.looksConfirmed = confirmedLooks; out.colorInMr = { eyes: read(), confirmed: confirmed(n) };
      out.reports = reports.filter(stage => stage.startsWith('environment:'));
      out.glError = gl.getError();
      return out;
    }
    ask(1, '#112233');
    out.colorConfirmed = await until(1);
    out.color = read();
    if (scenario === 'vr' || scenario === 'native-vr') {
      // A pick whose lifetime ran out before its first frame is never drawn or confirmed; the last confirmed Color stays.
      ask(4, '#aa5522', 1);
      await tick(); await tick();
      const during: string[] = [];
      for (let i = 0; i < 10; i++) { await frame(); during.push(JSON.stringify(read())); }
      out.timedOut = { eyes: read(), confirmed: confirmed(4), seen: [...new Set(during)] };
      ask(5, '#aa5522');
      out.secondConfirmed = await until(5);
      out.second = read();
      // Two tentative draws whose report answers are held: the newer one has the earlier local cutoff. The first frame after that
      // cutoff shows the last confirmed Color, never the older superseded draw; the answers, once given, confirm the newer one.
      let release!: () => void;
      heldReports = new Promise<void>(resolve => { release = resolve; });
      ask(40, '#224466', 8000); await frame();
      const drawnA = read();
      ask(41, '#446688', 300); await frame();
      const drawnB = read();
      await new Promise<void>(resolve => setTimeout(resolve, 400));
      session.frame();
      const afterCutoff = read();
      out.supersession = { drawnA, drawnB, afterCutoff, answeredWhileHeld: answered.some(stage => stage === `environment:${uuid(40)}:ok` || stage === `environment:${uuid(41)}:ok`) };
      heldReports = undefined; release();
      for (let i = 0; i < 40 && !confirmed(41); i++) await frame();
      await frame();
      out.supersession = { ...(out.supersession as object), settled: read() };
      ask(20, '#112233');
      out.backToColor = await until(20);
      out.backToColorEyes = read();
      // The headset still the panel asks for: the page draws both eyes offscreen and uploads them side by side.
      const first = stills.length;
      app.runtime.applyHeadsetPointer({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK, polledAt: performance.now(), capture: { requestId: uuid(30) } } as never);
      for (let i = 0; i < 60 && stills.length === first; i++) { await frame(); if (stills.length === first) await tick(); }
      const still = stills[first];
      if (!still?.blob?.size) out.still = { query: still?.search ?? null, refused: true };
      else {
        const bitmap = await Promise.race([createImageBitmap(still.blob), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('still decode timed out')), 3000))]), canvas = document.createElement('canvas');
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d')!; context.drawImage(bitmap, 0, 0);
        const at = (x: number) => Array.from(context.getImageData(x, 64, 1, 1).data);
        out.still = { query: still.search, width: bitmap.width, eyes: [at(32), at(bitmap.width / 2 + 32)] };
      }
      if (scenario === 'native-vr') {
        // A second native session on the same page: its first drawn frames keep the confirmed Color.
        const firstSession = session, firstLayer = session.renderState.baseLayer, before = reports.length;
        await app.runtime.exitXR();
        try { await app.runtime.enterXR(); } catch (error) { out.reentryError = String(error); }
        const button = document.querySelector('button') as HTMLButtonElement | null;
        if (!app.runtime.xrMode) { button?.click(); for (let i = 0; i < 100 && !app.runtime.xrMode; i++) await tick(); }
        for (let i = 0; i < 100 && !session.renderState.baseLayer; i++) await tick();
        out.reentryFresh = session !== firstSession;
        out.reentryFramebuffer = !!session.renderState.baseLayer && session.renderState.baseLayer !== firstLayer;
        session.frame();
        out.reentryFirstFrame = read();
        await frame();
        out.reentry = read();
        out.reentryReports = reports.slice(before);
      }
    }
    out.reports = reports.filter(stage => stage.startsWith('environment:'));
    out.glError = gl.getError();
    return out;
  } catch (error) {
    out.failure = String(error); out.debug = { xrMode: app.runtime.xrMode, presenting: (app.runtime as any).presenting, entering: (app.runtime as any).xrEntering, usable: (app.runtime as any).immersiveRun?.usable?.(), run: !!(app.runtime as any).immersiveRun }; out.requests = requests; out.reports = reports;
    return out;
  } finally {
    await app.runtime.exitXR(); app.dispose(); renderer.dispose(); globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, '__APP_HAND_POLICY__'); Reflect.deleteProperty(globalThis, '__APP_XR_INPUTS__');
  }
}
