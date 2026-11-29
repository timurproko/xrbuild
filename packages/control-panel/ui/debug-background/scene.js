// A genuinely empty renderer. No user app, input devices, simulated values or workspace project.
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
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .1, 10);
camera.position.z = 1;
const frames = new FrameTopic(channel, { hostNow: () => host.hostNow(), latencyMs: () => null });
const counters = new RendererTopic(channel, { hostNow: () => host.hostNow(), info: () => renderer.info, eyeSize: () => ({ width: 256, height: 256 }) });
let stopped = false, handle = 0, previous = null, heartbeat = performance.now(), intervals = [];
function frame(now) {
  if (stopped) return;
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
addEventListener('pagehide', () => { stopped = true; cancelAnimationFrame(handle); frames.dispose(); counters.dispose(); channel.close(); renderer.dispose(); }, { once: true });
