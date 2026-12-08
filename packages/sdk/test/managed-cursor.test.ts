import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { appLaunchUrl, appResumeUrl, createXrb, createXrbApp } from '../src/index.ts';
import { FakeSocket, viewMessage } from './fixtures.ts';

for (const cursorStyle of ['auto', 'system', 'ring', 'ring-dot', 'arrow'] as const) for (const projection of ['perspective', 'orthographic'] as const) {
  for (const disabledBy of ['none', 'option', 'launch'] as const) {
    test(`managed ${projection} ${cursorStyle} cursor, mouse disabled by ${disabledBy}`, () => {
      const g = globalThis as typeof globalThis & Record<string, unknown>;
      const saved = new Map(['innerWidth', 'innerHeight', 'location'].map(key => [key, g[key]]));
      Object.assign(g, { innerWidth: 1600, innerHeight: 900, location: { search: disabledBy === 'launch' ? '?app-mouse=0' : '' } });
      const handlers = new Map<string, (event: PointerEvent) => void>();
      const renderer = {
        domElement: {
          style: { cursor: 'crosshair' }, addEventListener: (name: string, handler: (event: PointerEvent) => void) => handlers.set(name, handler),
          removeEventListener: (name: string) => handlers.delete(name),
          getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }),
        },
        xr: { isPresenting: false, enabled: false, getSession: () => null },
        setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setAnimationLoop() {}, render() {},
      } as unknown as THREE.WebGLRenderer;
      let app: ReturnType<typeof createXrbApp> | undefined;
      try {
        app = createXrbApp(renderer, { projection, xrb: { mouse: disabledBy !== 'option', pointer: false, cursor: cursorStyle }, autoStart: false });
        assert.equal(app.xrb.cursorObject.parent, app.scene, 'no per-app cursor setup');
        assert.equal(app.xrb.mouseEnabled, disabledBy === 'none');
        assert.equal(app.xrb.cursorStyle, cursorStyle);
        const system = cursorStyle === 'system' || cursorStyle === 'auto';  // auto in a browser is the system pointer
        assert.equal(app.xrb.effectiveCursorStyle, cursorStyle === 'auto' ? 'system' : cursorStyle);
        assert.equal(renderer.domElement.style.cursor, disabledBy === 'none' && system ? 'auto' : 'none');
        app.xrb.render(app.scene, app.camera);
        handlers.get('pointermove')?.({ clientX: 800, clientY: 450 } as PointerEvent);
        app.xrb.render(app.scene, app.camera);
        assert.equal(app.xrb.cursorObject.visible, disabledBy === 'none' && !system);
        if (disabledBy === 'none') {
          assert.ok(app.xrb.cursorObject.position.length() < 1e-8, 'ring follows mouse onto the glass');
          handlers.get('pointerleave')?.({} as PointerEvent);
          app.xrb.render(app.scene, app.camera);
          assert.equal(app.xrb.cursorObject.visible, false);
        } else {
          app.xrb.bindMouse();
          assert.equal(handlers.has('pointermove'), false, 'explicit legacy binding cannot bypass disabled Mouse');
        }
        const cursor = app.xrb.cursorObject;
        app.dispose(); app = undefined;
        assert.equal(cursor.parent, null);
        assert.equal(renderer.domElement.style.cursor, 'crosshair', 'disposal restores the original element cursor');
      } finally {
        app?.dispose();
        for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
      }
    });
  }
}

for (const style of ['system', 'ring', 'ring-dot', 'arrow'] as const) for (const disabled of ['none', 'host', 'option']) test(`native ${style} cursor survives view switches; disabled by ${disabled}`, () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location'].map(key => [key, g[key]]));
  const styles: string[] = [];
  FakeSocket.all.length = 0;
  Object.assign(g, { location: { search: `?app-cursor=${style}` }, WebSocket: FakeSocket, __XRB_HOST__: {
    version: 2, stereo: false, switchable: true, mouseEnabled: disabled !== 'host',
    display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450 },
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000,
    setCursorStyle: (value: string) => styles.push(value),
  } });
  const renderer = {
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  let app: ReturnType<typeof createXrbApp> | undefined;
  try {
    app = createXrbApp(renderer, { xrb: { mouse: disabled !== 'option', pointer: false, cursor: 'ring-dot' }, autoStart: false });
    assert.equal(app.xrb.cursorStyle, style, 'launch preference wins over app default');
    assert.equal(app.xrb.mouseEnabled, disabled === 'none');
    assert.deepEqual(styles, [disabled === 'none' ? style : 'ring-dot']);
    for (const stereo of [true, false, true]) {
      FakeSocket.all[0].receive(viewMessage(stereo, true, 800, 450));
      assert.equal(app.xrb.stereo, stereo);
      assert.equal(renderer.domElement.style.cursor, disabled === 'none' && style === 'system' ? 'auto' : 'none');
      assert.equal(styles.length, 1, 'view switches do not replace native cursor policy');
    }
    app.dispose(); app = undefined;
    assert.equal(styles.at(-1), 'system');
    assert.equal(renderer.domElement.style.cursor, 'crosshair');
  } finally {
    app?.dispose();
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

for (const spans of [true, false]) for (const disabled of [false, true]) test(`auto cursor follows the view; pointer spans panel ${spans}, mouse disabled ${disabled}`, () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location'].map(key => [key, g[key]]));
  const styles: string[] = [];
  FakeSocket.all.length = 0;
  Object.assign(g, { location: { search: disabled ? '?app-mouse=0' : '' }, WebSocket: FakeSocket, __XRB_HOST__: {
    version: 2, stereo: true, switchable: true, mouseEnabled: true,
    display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450, pointerSpansPanel: spans },
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000,
    setCursorStyle: (value: string) => styles.push(value),
  } });
  const renderer = {
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  let app: ReturnType<typeof createXrbApp> | undefined;
  try {
    app = createXrbApp(renderer, { xrb: { pointer: false }, autoStart: false });
    assert.equal(app.xrb.cursorStyle, 'auto', 'auto is the default');
    assert.equal(app.xrb.pointerSpansPanel, spans);
    const shown = (stereo: boolean) => (stereo && spans ? 'arrow' : 'system');
    const native = (stereo: boolean) => (disabled ? 'ring-dot' : shown(stereo));
    assert.equal(app.xrb.effectiveCursorStyle, shown(true));
    assert.equal(app.xrb.cursorObject.style, shown(true));
    // The runtime starts before the managed app mounts its cursor: auto is the system pointer until then.
    const expected = disabled ? ['ring-dot'] : spans ? ['system', 'arrow'] : ['system'];
    assert.deepEqual(styles, expected);
    for (const stereo of [false, true, false]) {
      FakeSocket.all[0].receive(viewMessage(stereo, true, 800, 450));
      assert.equal(app.xrb.effectiveCursorStyle, shown(stereo));
      assert.equal(app.xrb.cursorObject.style, shown(stereo));
      assert.equal(renderer.domElement.style.cursor, !disabled && shown(stereo) === 'system' ? 'auto' : 'none');
      if (expected.at(-1) !== native(stereo)) expected.push(native(stereo));
      assert.deepEqual(styles, expected, 'the host hears each resolved style once');
    }
    app.dispose(); app = undefined;
    assert.equal(styles.at(-1), 'system');
  } finally {
    app?.dispose();
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

for (const spans of [true, false]) test(`stereo mouse mapping when the pointer spans the panel: ${spans}`, () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location', 'innerWidth', 'innerHeight'].map(key => [key, g[key]]));
  FakeSocket.all.length = 0;
  const display = { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450, pointerSpansPanel: spans };
  Object.assign(g, { innerWidth: 1600, innerHeight: 450, location: { search: '?app-cursor=ring' }, WebSocket: FakeSocket, __XRB_HOST__: {
    version: 2, stereo: true, switchable: true, mouseEnabled: true, display,
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000, setCursorStyle() {},
  } });
  const handlers = new Map<string, (event: PointerEvent) => void>();
  const renderer = {
    domElement: {
      style: { cursor: '' }, addEventListener: (name: string, handler: (event: PointerEvent) => void) => handlers.set(name, handler),
      removeEventListener: (name: string) => handlers.delete(name),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 450 }),
    },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  let app: ReturnType<typeof createXrbApp> | undefined;
  try {
    app = createXrbApp(renderer, { xrb: { pointer: false }, autoStart: false });
    app.xrb.render(app.scene, app.camera);
    assert.equal(app.xrb.stereo, true);
    const panel = app.xrb.view.panel, eyes = app.xrb.currentEyes;
    const centre = [0, 1, 2].map(i => (eyes.left[i] + eyes.right[i]) / 2);
    for (const u of [0.05, 0.3, 0.5, 0.7, 0.95]) {
      handlers.get('pointermove')!({ clientX: u * 1600, clientY: 225 } as PointerEvent);
      const ray = app.xrb.interaction.pointer!.ray.clone().applyMatrix4(panel.toPanel);
      const t = -ray.origin.z / ray.direction.z;
      const glassX = ray.origin.x + ray.direction.x * t;
      // With the capability the physical pointer is on the panel: u across the whole window is u across the
      // panel, seen from the centre eye. Without it each half of the page is one eye's view.
      const right = u >= 0.5, panelU = spans ? u : Math.min(1, right ? (u - 0.5) * 2 : u * 2);
      const eye = spans ? centre : (right ? eyes.right : eyes.left);
      assert.ok(Math.abs(glassX - (panelU - 0.5) * display.widthM) < 1e-6, `u=${u}: glass x ${glassX}`);
      assert.ok(ray.origin.distanceTo(new THREE.Vector3(eye[0], eye[1], eye[2])) < 1e-6, `u=${u}: ray from the ${spans ? 'centre' : right ? 'right' : 'left'} eye`);
    }
  } finally {
    app?.dispose();
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

test('Mouse input selection follows launcher destinations and returns', () => {
  for (const mouse of ['0', '1']) {
    const launcher = `http://127.0.0.1:5181/preview/launcher/?app-mouse=${mouse}`;
    const destination = appLaunchUrl('http://127.0.0.1:5181/preview/test/', { returnUrl: launcher });
    assert.equal(new URL(destination).searchParams.get('app-mouse'), mouse);
    assert.equal(new URL(appResumeUrl(launcher, 'perspective')).searchParams.get('app-mouse'), mouse);
  }
});

test('every cursor style follows launcher destinations and returns', () => {
  for (const cursor of ['auto', 'system', 'ring', 'ring-dot', 'arrow']) {
    const launcher = `http://127.0.0.1:5181/preview/launcher/?app-cursor=${cursor}`;
    const destination = appLaunchUrl('http://127.0.0.1:5181/preview/test/', { returnUrl: launcher });
    assert.equal(new URL(destination).searchParams.get('app-cursor'), cursor);
    assert.equal(new URL(appResumeUrl(launcher, 'perspective')).searchParams.get('app-cursor'), cursor);
  }
  const unknown = appLaunchUrl('http://127.0.0.1:5181/preview/test/', { returnUrl: 'http://127.0.0.1:5181/preview/launcher/?app-cursor=bad' });
  assert.equal(new URL(unknown).searchParams.get('app-cursor'), null);
});

for (const mount of [false, true]) test(`legacy runtime with auto ${mount ? 'mounting' : 'never mounting'} cursorObject on a capable panel`, () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location'].map(key => [key, g[key]]));
  const styles: string[] = [];
  FakeSocket.all.length = 0;
  Object.assign(g, { location: { search: '' }, WebSocket: FakeSocket, __XRB_HOST__: {
    version: 2, stereo: true, switchable: true, mouseEnabled: true,
    display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450, pointerSpansPanel: true },
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000,
    setCursorStyle: (value: string) => styles.push(value),
  } });
  const renderer = {
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  let runtime: ReturnType<typeof createXrb> | undefined;
  try {
    runtime = createXrb(renderer, { pointer: false });
    assert.equal(runtime.cursorStyle, 'auto');
    // Nothing would draw a scene arrow: keep the system pointer rather than hide every pointer.
    assert.equal(runtime.effectiveCursorStyle, 'system');
    assert.deepEqual(styles, ['system']);
    assert.equal(renderer.domElement.style.cursor, 'auto');
    if (mount) {
      const scene = new THREE.Scene(), group = new THREE.Group();
      group.add(runtime.cursorObject);
      assert.equal(runtime.effectiveCursorStyle, 'system', 'not yet under a scene');
      scene.add(group);
      runtime.render(scene, new THREE.PerspectiveCamera());
      assert.equal(runtime.effectiveCursorStyle, 'arrow', 'mounted under a scene: re-resolved on the next frame');
      assert.deepEqual(styles, ['system', 'arrow']);
      assert.equal(renderer.domElement.style.cursor, 'none');
      group.remove(runtime.cursorObject);
      assert.deepEqual(styles, ['system', 'arrow', 'system'], 'unmounting brings the system pointer back');
    } else {
      runtime.render(new THREE.Scene(), new THREE.PerspectiveCamera());
      assert.deepEqual(styles, ['system']);
    }
    runtime.dispose(); runtime = undefined;
    assert.equal(styles.at(-1), 'system');
    assert.equal(renderer.domElement.style.cursor, 'crosshair', 'disposal restores the element cursor');
  } finally {
    runtime?.dispose();
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

// A packaged app has no launch parameters: its host reports the app's Cursor setting, which wins over the code default.
test('a packaged host reports the app cursor setting, which wins over the app default', () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location'].map(key => [key, g[key]]));
  FakeSocket.all.length = 0;
  const host = (cursorStyle?: string) => ({
    version: 2, stereo: false, switchable: true, mouseEnabled: true, ...(cursorStyle ? { cursorStyle } : {}),
    display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450 },
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000, setCursorStyle() {},
  });
  const renderer = () => ({
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer);
  try {
    for (const [reported, expected] of [['ring', 'ring'], ['system', 'system'], ['arrow', 'arrow'], ['auto', 'auto'], [undefined, 'ring-dot']] as const) {
      Object.assign(g, { location: { search: '' }, WebSocket: FakeSocket, __XRB_HOST__: host(reported) });
      const app = createXrbApp(renderer(), { xrb: { mouse: true, pointer: false, cursor: 'ring-dot' }, autoStart: false });
      try { assert.equal(app.xrb.cursorStyle, expected, `host reports ${reported}`); } finally { app.dispose(); }
    }
    Object.assign(g, { location: { search: '?app-cursor=system' }, __XRB_HOST__: host('ring') });
    const app = createXrbApp(renderer(), { xrb: { mouse: true, pointer: false, cursor: 'ring-dot' }, autoStart: false });
    try { assert.equal(app.xrb.cursorStyle, 'system', 'a launch parameter still wins'); } finally { app.dispose(); }
  } finally {
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

for (const spans of [true, false]) test(`system is drawn in the scene in 3D when the pointer spans the panel (${spans}); the OS pointer is hidden then`, () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location'].map(key => [key, g[key]]));
  const styles: string[] = [];
  FakeSocket.all.length = 0;
  Object.assign(g, { location: { search: '?app-cursor=system&app-cursor-scale=1.5' }, WebSocket: FakeSocket, __XRB_HOST__: {
    version: 2, stereo: true, switchable: true, mouseEnabled: true, cursorScale: 2,
    display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450, pointerSpansPanel: spans },
    eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000,
    setCursorStyle: (value: string) => styles.push(value),
  } });
  const renderer = {
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  let app: ReturnType<typeof createXrbApp> | undefined;
  try {
    app = createXrbApp(renderer, { xrb: { pointer: false }, autoStart: false });
    assert.equal(app.xrb.cursorStyle, 'system');
    assert.equal(app.xrb.cursorObject.cursorScale, 1.5, 'the launch parameter wins over the host configuration');
    const shown = (stereo: boolean) => (stereo && spans ? 'pointer' : 'system');
    for (const stereo of [true, false, true]) {
      FakeSocket.all[0].receive(viewMessage(stereo, true, 800, 450));
      assert.equal(app.xrb.effectiveCursorStyle, shown(stereo));
      assert.equal(app.xrb.cursorObject.style, shown(stereo));
      assert.equal(renderer.domElement.style.cursor, shown(stereo) === 'system' ? 'auto' : 'none', 'the page hides the OS pointer for the drawn one');
      assert.equal(styles.at(-1), shown(stereo) === 'pointer' ? 'arrow' : 'system', 'the host hides the OS pointer for the drawn one');
    }
    app.dispose(); app = undefined;
    assert.equal(styles.at(-1), 'system');
  } finally {
    app?.dispose();
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

test('a packaged app takes its cursor scale from the host configuration', () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location'].map(key => [key, g[key]]));
  FakeSocket.all.length = 0;
  const renderer = {
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  try {
    for (const [hostScale, option, expected] of [[2, 1.2, 2], [undefined, 1.2, 1.2], [undefined, undefined, 1], [9, undefined, 1]] as const) {
      Object.assign(g, { location: { search: '' }, WebSocket: FakeSocket, __XRB_HOST__: {
        version: 2, stereo: false, switchable: false, mouseEnabled: true, ...(hostScale === undefined ? {} : { cursorScale: hostScale }),
        display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450 },
        eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000, setCursorStyle() {},
      } });
      const app = createXrbApp(renderer, { xrb: { pointer: false, ...(option === undefined ? {} : { cursorScale: option }) }, autoStart: false });
      assert.equal(app.xrb.cursorObject.cursorScale, expected, `host ${hostScale}, option ${option}`);
      app.dispose();
    }
  } finally {
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

test('a run from the panel follows the app cursor live: style and scale change, and System in 2D gives the OS pointer back', async () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['__XRB_HOST__', 'WebSocket', 'location', 'fetch'].map(key => [key, g[key]]));
  const styles: string[] = [], reads: string[] = [];
  let served: { status: number; body?: unknown } = { status: 200, body: { cursor: 'system', cursorScale: 1 } };
  FakeSocket.all.length = 0;
  const search = '?app-panel=http%3A%2F%2F127.0.0.1%3A5192%2F&app-project=workspace%3Asample-app&app-cursor=system&app-hand-profile-run=run-1';
  Object.assign(g, { location: { search, href: `https://app.local/index.html${search}` }, WebSocket: FakeSocket,
    fetch: async (url: URL) => { if (new URL(String(url)).pathname === '/api/app-cursor') reads.push(String(url)); return { status: served.status, ok: served.status === 200, text: async () => JSON.stringify(served.body) }; },
    __XRB_HOST__: {
      version: 2, stereo: true, switchable: true, mouseEnabled: true,
      display: { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 800, pixelsH: 450, pointerSpansPanel: true },
      eye: { width: 800, height: 450 }, channel: { url: 'ws://127.0.0.1:1/?token=t' }, hostNow: () => 1000,
      setCursorStyle: (value: string) => styles.push(value),
    } });
  const renderer = {
    domElement: { style: { cursor: 'crosshair' }, addEventListener() {}, removeEventListener() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  const settle = async (check: () => boolean) => { for (let i = 0; i < 40 && !check(); i++) await new Promise(r => setTimeout(r, 50)); };
  let app: ReturnType<typeof createXrbApp> | undefined;
  try {
    app = createXrbApp(renderer, { xrb: { pointer: false }, autoStart: false });
    const xrb = app.xrb;
    FakeSocket.all[0].receive(viewMessage(true, true, 800, 450));
    await settle(() => reads.length > 0);
    assert.equal(new URL(reads[0]).pathname, '/api/app-cursor', 'the run reads its cursor from the panel');
    assert.equal(new URL(reads[0]).searchParams.get('run'), 'run-1', 'within its own run scope');
    assert.equal(xrb.effectiveCursorStyle, 'pointer');
    // The person picks Ring at 2x in the panel during the run.
    served = { status: 200, body: { cursor: 'ring', cursorScale: 2 } };
    await settle(() => xrb.cursorStyle === 'ring');
    assert.equal(xrb.cursorStyle, 'ring');
    assert.equal(xrb.cursorObject.style, 'ring');
    assert.equal(xrb.cursorObject.requestedStyle, 'ring');
    assert.equal(xrb.cursorScale, 2);
    assert.equal(styles.at(-1), 'ring', 'the host keeps the OS pointer hidden');
    // 2D view, then back to System: the real OS pointer returns, shown by the page and the host.
    FakeSocket.all[0].receive(viewMessage(false, true, 800, 450));
    assert.equal(xrb.effectiveCursorStyle, 'ring');
    assert.equal(renderer.domElement.style.cursor, 'none');
    served = { status: 200, body: { cursor: 'system', cursorScale: 1.5 } };
    await settle(() => xrb.cursorStyle === 'system');
    assert.equal(xrb.effectiveCursorStyle, 'system');
    assert.equal(renderer.domElement.style.cursor, 'auto', 'the page shows the OS pointer again');
    assert.equal(styles.at(-1), 'system', 'the host shows the OS pointer again');
    assert.equal(xrb.cursorScale, 1.5);
    // Back in 3D, System is the drawn pointer again; invalid answers change nothing; the run's end stops the reads.
    FakeSocket.all[0].receive(viewMessage(true, true, 800, 450));
    assert.equal(xrb.effectiveCursorStyle, 'pointer');
    assert.equal(styles.at(-1), 'arrow');
    served = { status: 200, body: { cursor: 'giant', cursorScale: 40 } };
    const before = reads.length;
    await settle(() => reads.length > before);
    assert.equal(xrb.cursorStyle, 'system');
    assert.equal(xrb.cursorScale, 1.5);
    served = { status: 404 };
    const ended = reads.length;
    await settle(() => reads.length > ended);
    const stopped = reads.length;
    await new Promise(r => setTimeout(r, 1300));
    assert.equal(reads.length, stopped, 'no more reads after the run ends');
  } finally {
    app?.dispose();
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

test('a packaged app or a page without a panel run never reads a live cursor', async () => {
  const { appCursorEndpoint, watchAppCursor } = await import('../../runtime/src/app-cursor-client.ts');
  assert.equal(appCursorEndpoint('https://app.local/index.html'), null, 'a package has no panel');
  assert.equal(appCursorEndpoint('https://example.com/?app-panel=http%3A%2F%2F127.0.0.1%3A5192%2F&app-project=x&app-hand-profile-run=r'), null, 'only the run itself');
  assert.equal(appCursorEndpoint('http://127.0.0.1:5192/preview/x/?app-panel=http%3A%2F%2F127.0.0.1%3A5192%2F&app-project=x&app-preview-token=t&app-preview-session=s&app-preview-route=%2Fpreview%2Fx%2F')?.pathname, '/api/app-cursor', 'a browser run reads it');
  let called = false;
  assert.equal(watchAppCursor({ href: 'https://app.local/index.html', apply: () => {}, fetch: (async () => { called = true; }) as never }), null);
  assert.equal(called, false);
});
