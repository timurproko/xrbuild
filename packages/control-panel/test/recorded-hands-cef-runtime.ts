// Real app Runtime and native hand consumer. Only GPU drawing is stubbed; no alternate input pipeline.
import * as THREE from 'three';
import { Runtime, VolumeTarget, PokeTarget, PinchTarget, GrabTarget } from '@app/runtime';

export function handsRuntime(report: () => void, mouse = false) {
  const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:640px;height:480px'; document.body.append(canvas);
  const mouseDom: object[] = [];
  if (mouse) {
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;background:#123';
    for (const type of ['pointerdown','pointerup','pointercancel','click']) canvas.addEventListener(type, (e: any) => {
      mouseDom.push({ type, trusted: e.isTrusted, tagged: e.recordedInputCancel === true, button: e.button }); report();
    });
  }
  const dom: string[] = []; for (const type of ['pointerdown','pointerup','click']) canvas.addEventListener(type, () => { dom.push(type); report(); });
  const renderer = {
    domElement: canvas, info: { render: { calls: 0, triangles: 0, points: 0, lines: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] },
    xr: { enabled: false, isPresenting: false, getSession: () => null },
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setClearColor() {},
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(640, 480), setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  const app = new Runtime(renderer, { hands: { nativePinch: true }, xr: { button: false }, mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 } });
  if (mouse) app.bindMouse();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.z = .5;
  const events: string[] = [], contacts: string[] = []; let frozen = false, renders = 0, target: any;
  app.on(e => { events.push(e.type); report(); });
  const draw = () => { if (!frozen) { app.render(scene, camera); renders++; } };
  const timer = setInterval(() => { draw(); report(); }, 20);
  const internal = app as any, source = () => internal.nativeHands;
  // null: no recorded-input barrier, so any pinch may press. Otherwise the hands whose fresh live neutral pose the
  // barrier has accepted; only those may press. An open pose on a coasting or stale frame shows in hands but not here.
  // 'unreadable': PointerEmulation no longer has these private fields, and the fixture fails instead of skipping its wait.
  const pointerRearmed = () => {
    const pointer = app.pointer as any;
    if (typeof pointer?.recordedBarrier !== 'boolean' || !(pointer.rearm instanceof Map)) return 'unreadable';
    return pointer.recordedBarrier ? [...pointer.rearm].filter(([, state]: any) => state.neutral).map(([id]: any) => id) : null;
  };
  return {
    snapshot() { return { active: source()?.active, inputTime: source()?.source.inputTime, capture: source()?.source.visibleCapture,
      pointerDown: app.pointer?.state.down ?? false, pointerRearmed: pointerRearmed(), dom, mouseDom, hands: app.currentHands.map(h => ({ id: h.id, pinching: h.pinching, grabbing: h.grabbing, tip: h.tip })), events, contacts,
      held: target?.state.held ?? false, renders, policy: internal.handIngress.policy, stereo: app.stereo,
      liveCapture: internal.liveHandCapture, received: internal.channel?.counts.hands ?? 0, connected: internal.channel?.connected, profile: internal.handIngress.profile.offsetMm }; },
    async command(command: any) {
      if (command.type === 'hands-input-barrier') await new Promise<void>(resolve => {
        const channel = new MessageChannel(); channel.port1.onmessage = () => { channel.port1.close(); channel.port2.close(); resolve(); }; channel.port2.postMessage(null);
      });
      if (command.type === 'hands-freeze') frozen = command.value;
      if (command.type === 'hands-draw') draw();
      if (command.type === 'hands-target') {
        if (target) { internal.interaction.remove(target); scene.remove(target.object); }
        const object = new THREE.Object3D(); scene.add(object); scene.updateMatrixWorld(true);
        target = command.shape === 'volume' ? new VolumeTarget(object, { radius: .05 })
          : command.shape === 'pinch' ? new PinchTarget(object, { radius: .05 })
          : command.shape === 'grab' ? new GrabTarget(object, { radius: .05 })
          : new PokeTarget(object, { inside: (x, y) => Math.abs(x) < .05 && Math.abs(y) < .05, top: 0, travel: .01 });
        internal.interaction.add(target); internal.interaction.setModal(command.shape === 'modal-poke' ? object : null);
        target.on((e: any) => { contacts.push(`${e.type}:${e.reason ?? ''}`); report(); }); contacts.length = 0;
      }
      if (command.type === 'hands-profile') { internal.handIngress.profile.offsetMm.x = command.x; internal.handIngress.reset(performance.now(), 'geometry'); }
      if (command.type === 'hands-live-stop') await fetch('/fixture-input', { method: 'POST', body: JSON.stringify({ stop: true }) });
      if (command.type === 'hands-live') {
        const host = (globalThis as any).__APP_HOST__;
        await fetch('/fixture-input', { method: 'POST', body: JSON.stringify({ ...command, captureTimeMs: host.hostNow() }) });
      }
      if (command.type === 'hands-clear-events') { events.length = 0; contacts.length = 0; dom.length = 0; mouseDom.length = 0; }
      if (command.type === 'done') { clearInterval(timer); app.dispose(); }
    },
  };
}
