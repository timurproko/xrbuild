// A tiny real diagnostic scene. No user app, input devices, simulated metrics or workspace project.
import * as THREE from '/vendor/three.module.js';
import { getHostInfo } from '/sdk/host.js';
import { HostChannel } from '/sdk/channel.js';
import { FrameTopic } from '/sdk/debug-frame.js';
import { RendererTopic } from '/sdk/debug-renderer.js';

const host = getHostInfo();
if (!host) throw new Error('The background renderer requires the native diagnostic host.');
const channel = new HostChannel(host);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('scene'), antialias: false });
renderer.setSize(256, 256, false);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .1, 20);
scene.background = new THREE.Color(0x101820);
camera.position.set(0, 1, 3.5); camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight(0xddeeff, 0x334455, 2));
const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(2, 3, 4); scene.add(light);
const pixels = new Uint8Array(8 * 8 * 4);
for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
  const i = (y * 8 + x) * 4, color = (x + y) % 2 ? [110, 150, 255] : [225, 235, 255];
  pixels.set([...color, 255], i);
}
const texture = new THREE.DataTexture(pixels, 8, 8); texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
const cube = new THREE.Mesh(new THREE.BoxGeometry(.7, .7, .7), new THREE.MeshStandardMaterial({ map: texture, roughness: .5 }));
cube.position.x = -.65;
const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(.36, .12, 64, 12), new THREE.MeshStandardMaterial({ color: 0x63cca0, roughness: .35 }));
knot.position.x = .65; scene.add(cube, knot);
// Reuse bounded GPU resources while changing actual submitted work, not published measurements.
const extras = Array.from({ length: 6 }, (_, i) => {
  const source = i % 2 ? knot : cube, mesh = new THREE.Mesh(source.geometry, source.material);
  mesh.scale.setScalar(.22); scene.add(mesh); return mesh;
});
const frames = new FrameTopic(channel, { hostNow: () => host.hostNow(), latencyMs: () => null });
const counters = new RendererTopic(channel, { hostNow: () => host.hostNow(), info: () => renderer.info, eyeSize: () => ({ width: 256, height: 256 }) });
let stopped = false, handle = 0, previous = null, heartbeat = performance.now(), intervals = [];
function frame(now) {
  if (stopped) return;
  cube.rotation.set(now * .0004, now * .0007, 0); knot.rotation.set(now * .0003, now * .0005, 0);
  const visible = Math.floor(now / 900) % (extras.length + 1);
  extras.forEach((mesh, i) => {
    const angle = now * .0003 + i * Math.PI / 3;
    mesh.visible = i < visible;
    mesh.position.set(Math.cos(angle) * 1.1, Math.sin(angle) * .85, 0);
    mesh.rotation.copy(i % 2 ? knot.rotation : cube.rotation);
  });
  const start = performance.now();
  counters.beforePass(); renderer.render(scene, camera); counters.pass();
  frames.frame(now, performance.now() - start); counters.frame(now);
  if (previous !== null) intervals.push(now - previous);
  previous = now;
  if (now - heartbeat >= 1000) {
    const sorted = intervals.slice().sort((a, b) => a - b), elapsed = now - heartbeat;
    channel.sendHeartbeat({ fps: intervals.length * 1000 / elapsed, frameMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
      latencyMs: null, eyeWidth: 256, eyeHeight: 256 });
    intervals = []; heartbeat = now;
  }
  handle = requestAnimationFrame(frame);
}
handle = requestAnimationFrame(frame);
addEventListener('pagehide', () => { stopped = true; cancelAnimationFrame(handle); frames.dispose(); counters.dispose(); channel.close(); for (const mesh of [cube, knot]) { mesh.geometry.dispose(); mesh.material.dispose(); } texture.dispose(); renderer.dispose(); }, { once: true });
