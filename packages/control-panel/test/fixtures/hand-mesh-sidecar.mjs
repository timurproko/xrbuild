// The only test processor. No model, device, download or product installation.
import { meshPacket, readMeshPacket, encodeMeshResult } from '@app/runtime/core';
let bytes = Buffer.alloc(0), settings = {}, start, lastControl, stopping = false;
const flag = name => process.argv.includes(`--${name}`);
process.stdin.on('end', () => { if (!flag('ignore-stop') && !(flag('late-ack-on-stop') && stopping)) process.exit(0); });
process.stdin.on('error', () => process.exit(0));
process.stdout.on('error', () => process.exit(0));
const ack = (m, type) => {
  const reply = { type, version: m.version, ...(m.version === 2 ? { runId: m.runId, owner: m.owner, id: m.id, settingsVersion: m.settingsVersion,
    settingsGeneration: m.settingsGeneration, settings: { ...m.settings }, ...(type === 'ready' ? { capabilities: m.capabilities } : {}) } : {}) };
  if (flag(`empty-${type}-settings`)) reply.settings = {};
  const omitted = process.argv.find(arg => arg.startsWith(`--omit-${type}=`))?.split('=')[1];
  if (omitted) delete reply[omitted];
  const setting = process.argv.find(arg => arg.startsWith(`--omit-${type}-setting=`))?.split('=')[1];
  if (setting && reply.settings) delete reply.settings[setting];
  return reply;
};
process.stdin.on('data', chunk => {
  bytes = Buffer.concat([bytes, chunk]);
  while (bytes.length >= 12) {
    const size = 12 + bytes.readUInt32LE(4) + bytes.readUInt32LE(8); if (bytes.length < size) break;
    const { meta: m } = readMeshPacket(bytes.subarray(0, size)); bytes = bytes.subarray(size);
    if (m.type === 'stop') {
      stopping = true;
      if (flag('ignore-stop')) continue;
      if (flag('late-ack-on-stop') && lastControl) {
        process.stdout.write(meshPacket(ack(lastControl, lastControl.type === 'start' ? 'ready' : 'configured')));
        setTimeout(() => process.exit(0), 50); continue;
      }
      process.exit(0);
    }
    if (m.type === 'start' || m.type === 'configure') {
      lastControl = m;
      if (m.type === 'start' || !flag('retain-configured-settings')) settings = m.settings;
      if (m.type === 'start') start = m;
      const reply = ack(m, m.type === 'start' ? 'ready' : 'configured');
      if (settings.mode === 'bad-ack') reply.runId = 'foreign';
      if (m.type === 'configure' && settings.mode === 'stale-ack') process.stdout.write(meshPacket({ ...reply, settingsGeneration: m.settingsGeneration - 1 }));
      // falling-progress: 0.6 (models) once, then 0.2 (assets) for ever; the panel's bar must not follow it back.
      let reports = 0;
      const progress = m.version === 2 && settings.progress ? setInterval(() => process.stdout.write(meshPacket({ ...ack(m, 'preparing'),
        ...(settings.mode === 'falling-progress' ? reports++ ? { progress: .2, step: 'assets' } : { progress: .6, step: 'models' } : { progress: .5, step: 'models' }) })), 100) : null;
      if (settings.mode === 'no-ack' || settings.mode === 'endless-progress' || settings.mode === 'falling-progress') continue;
      if (settings.mode === 'early-ready') reply.settingsGeneration = 0;
      setTimeout(() => {
        if (progress) clearInterval(progress);
        process.stdout.write(meshPacket(settings.mode === 'reject' ? { ...ack(m, 'failed'), reason: 'preparation-failed' } : reply));
      }, m.type === 'configure' ? settings.ackDelay ?? 0 : settings.startDelay ?? 0);
      continue;
    }
    if (m.type !== 'frame') process.exit(2);
    if (settings.mode === 'crash') process.exit(7);
    if (start?.version === 2 && !start.capabilities.includes('final-pose-observations-v1') && m.hands.some(h => h.observations !== undefined)) process.exit(8);
    // A processor that did not declare joint-frames-v1 must never be sent them.
    if (start?.version === 2 && !start.capabilities.includes('joint-frames-v1') && m.hands.some(h => h.jointFrames !== undefined)) process.exit(9);
    const values = { ...settings }; // Work snapshots never relabel old frames after configuration.
    setTimeout(() => {
      const count = values.vertices ?? 3;
      const meshes = m.hands.map(h => {
        // Frames make the mesh three vertices longer so a page can see them arrive without reading the wire.
        const n = h.jointFrames ? count + 3 : count, positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { positions.set(h.keypoints[i % 21], i * 3); normals[i * 3 + 2] = 1; }
        const triangles = count === 2859 ? 5692 : 1;
        const indices = new Uint32Array(triangles * 3); for (let i = 0; i < indices.length; i++) indices[i] = i % n;
        return { id: h.id, topology: h.jointFrames ? `fixture-${count}-frames` : `fixture-${count}`, positions, normals, indices };
      });
      const result = { type: 'result', epoch: m.epoch, sequence: m.sequence, revision: m.revision, meshes,
        ...(m.version === 2 ? { version: 2, runId: m.runId, settingsGeneration: m.settingsGeneration } : {}) };
      if (values.mode === 'wrong-epoch') result.epoch = 'retired';
      const packet = encodeMeshResult(result); if (values.mode === 'malformed') packet[0] = 0;
      process.stdout.write(packet);
    }, values.delay ?? 0);
  }
});
