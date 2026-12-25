// Trims the two hand timelines of the PC's present check (Dec 25, check 10) to what the replay test reads, per run: the
// tracker wrist of the hand seen most (capture time, the time the page admitted the pose, micrometres) and each draw's
// sample and display time, all after the first 10 s, with times counted from the first pose so the fixture holds no clock.
// Usage: node trim-timelines.mjs <timeline of the default present> <timeline of the next-refresh present> > hand-timelines-2026-12-25.json
import { readFileSync } from 'node:fs';
const SETTLE_MS = 10000;
function trim(path) {
  const trace = JSON.parse(readFileSync(path, 'utf8'));
  const from = trace.startQpcMs + SETTLE_MS;
  const ev = trace.events.filter(e => e[5] >= from);
  const admits = new Map(), samples = new Map(), counts = new Map();
  for (const e of ev) { if (e[0] === 11) admits.set(e[2], e[5]); if (e[0] === 13) samples.set(e[2], e[5]); if (e[0] === 18) counts.set(e[3], (counts.get(e[3]) ?? 0) + 1); }
  const hand = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const poseRows = [...new Map(ev.filter(e => e[0] === 18 && e[3] === hand).map(p => [p[2], p])).values()].filter(p => admits.has(p[2])).sort((a, b) => a[5] - b[5]);
  const origin = poseRows[0][5], t = v => Math.round((v - origin) * 100) / 100;
  const draws = ev.filter(d => d[0] === 17 && d[3] === hand && d[4] === 0).sort((a, b) => a[2] - b[2]);
  return {
    hand,
    poses: poseRows.map(p => [p[2], t(p[5]), t(admits.get(p[2])), p[7], p[8], p[9]]),
    draws: draws.map(d => [d[2], t(samples.get(d[2]) ?? d[5]), t(d[6])]),
  };
}
const [off, on] = process.argv.slice(2).map(trim);
process.stdout.write(JSON.stringify({
  note: 'Dec 25 check 10 hand timelines. poses: [sequence, capture ms, admit ms, wrist x, y, z in micrometres]; draws: [draw id, sample ms, display ms]. off: default present; on: next-refresh present.',
  off, on }) + '\n');
