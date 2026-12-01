/** Explicit synthetic/virtual-clock benchmark; never enrolled in the test glob or product UI. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { HandVisual } from '../src/hand-visual.ts';
import { PanelFrame } from '../src/stereo.ts';
import { encodeMeshResult, type MeshFrame, type MeshPose, type MeshSurface } from '../src/hand-mesh-protocol.ts';
import type { Hand } from '../src/hands.ts';
import type { Vec3 } from '../src/protocol.ts';
import { openHand } from './fixtures.ts';
import { meshMotion } from '../src/hand-mesh-motion.ts';
import { MESH_RETENTION_POLICY } from '../src/hand-mesh-retention.ts';
import { summarizeMotion, rejectionReason, percentiles, omitHand, workerDelay, type TimingProfile, type MotionRow } from './mesh-motion-metrics.ts';

export type Motion = 'still' | 'normal' | 'fast' | 'articulation-stress';
export function poseAt(ms: number, motion: Motion, id = 1): MeshPose {
  const t = ms / 1000, speed = motion === 'fast' ? 7 : motion === 'normal' ? 2 : motion === 'articulation-stress' ? 3 : 0;
  const angle = speed ? .7 * Math.sin(t * speed) : 0;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(.3 * Math.sin(t * speed), .4 * Math.sin(t * speed * .7), angle));
  const offset = new THREE.Vector3((id === 1 ? -.10 : .10) + .12 * Math.sin(t * speed), .03 * Math.cos(t * speed), .03 * Math.sin(t * speed * .6));
  const points = openHand([0, 0, 0]); if (id === 2) for (const p of points) p[0] *= -1;
  // Modest simultaneous finger articulation; separate deliberately severe articulation stress.
  const curl = motion === 'still' ? 0 : (motion === 'articulation-stress' ? 1.2 * Math.sin(t * 15) : .45 * Math.sin(t * 2.5));
  for (let f = 0; f < 5; f++) for (let j = 1; j < 4; j++) {
    const p = points[1 + f * 4 + j], base = points[1 + f * 4], length = .02 * j;
    p[1] = base[1] + length * Math.cos(curl); p[2] = base[2] + length * Math.sin(curl);
  }
  return { id, handedness: id === 1 ? 'right' : 'left', keypoints: points.map(p => new THREE.Vector3(...p).applyQuaternion(q).add(offset).toArray() as Vec3) };
}
/** Authored tube skin, not anatomical model/fitter output. ~2,800 vertices per hand. */
export function surfaceFor(pose: MeshPose): MeshSurface {
  const positions: number[] = [], indices: number[] = [];
  const addSegment = (a: Vec3, b: Vec3, radius: number) => {
    const start = positions.length / 3, direction = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    for (let ring = 0; ring <= 7; ring++) for (let c = 0; c <= 16; c++) {
      const theta = c / 16 * Math.PI * 2, p = new THREE.Vector3(radius * Math.cos(theta), direction.length() * ring / 7, radius * Math.sin(theta)).applyQuaternion(q).add(new THREE.Vector3(...a)); positions.push(...p.toArray());
      if (ring < 7 && c < 16) { const n = start + ring * 17 + c; indices.push(n, n + 17, n + 1, n + 1, n + 17, n + 18); }
    }
  };
  for (let f = 0; f < 5; f++) for (let j = 0; j < 4; j++) { const n = 1 + f * 4 + j; addSegment(pose.keypoints[j ? n - 1 : 0], pose.keypoints[n], j ? .005 : .009); }
  return { id: pose.id, topology: 'tube-skin-v1', positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}
export interface BenchPolicy { label: string; maxAgeMs: number; maxResidualM: number; carryMs?: number }
export const legacyPolicies: BenchPolicy[] = [
  { label: 'app-before', maxAgeMs: 100, maxResidualM: .01, carryMs: 0 },
  { label: 'hands-before', maxAgeMs: 500, maxResidualM: .02, carryMs: 250 },
];
const flush = async () => { for (let i = 0; i < 16; i++) await Promise.resolve(); };
export async function measureRetention(Client: typeof HandMeshClient, motion: Motion, hz: number, policy: BenchPolicy, profile: TimingProfile = 'heavy', omissions = 'none', latencyMs?: number[], seconds = 20) {
  let now = 0, closed = false;
  const scheduled: { at: number; callback: () => void }[] = [], rows: MotionRow[] = [], visual = new HandVisual(), panel = new PanelFrame();
  const supplied = new Map<number, { pose: MeshPose; at: number }>(), omitted = new Map<number, boolean>();
  const drawn = new WeakMap<Float32Array, MeshFrame>();
  const roundTrips: number[] = []; let workerHands = 0, workerOmissions = 0;
  const fetcher = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/connect')) return new Response(null, { status: 204 });
    const frame: MeshFrame = JSON.parse(init.body as string), sequence = frame.sequence;
    // Replay measured complete HTTP body latency when supplied. Otherwise add a labelled 12-ms transport assumption.
    const delay = latencyMs?.length ? latencyMs[sequence % latencyMs.length] : workerDelay(sequence, profile) + 12;
    return new Promise<Response>(resolve => scheduled.push({ at: now + delay, callback: () => {
      if (closed) { resolve(new Response(null, { status: 204 })); return; }
      const meshes = frame.hands.filter(p => !omitHand(sequence, p.id, omissions));
      if (now >= 2000) { roundTrips.push(delay); workerHands += frame.hands.length; workerOmissions += frame.hands.length - meshes.length; }
      for (const p of frame.hands) omitted.set(p.id, !meshes.some(m => m.id === p.id));
      for (const pose of meshes) supplied.set(pose.id, { pose, at: frame.sampleMs });
      resolve(new Response(encodeMeshResult({ type: 'result', epoch: frame.epoch, sequence: frame.sequence, revision: frame.revision, meshes: meshes.map(surfaceFor) }) as BodyInit));
    } }));
  }) as typeof fetch;
  const client = new Client({ version: 1, url: 'http://127.0.0.1:1234', token: 'a'.repeat(64) }, fetcher, () => now);
  if (policy.label !== 'shared') client.setDrawLimits(policy);
  await flush(); client.observed([1, 2]);
  const advance = async (to: number) => { while (true) { scheduled.sort((a, b) => a.at - b.at); if (!scheduled[0] || scheduled[0].at > to) break; const e = scheduled.shift()!; now = e.at; e.callback(); await flush(); } now = to; };
  for (let i = 0; i < hz * (seconds + 2); i++) {
    await advance(i * 1000 / hz);
    const poses = [poseAt(now, motion, 1), poseAt(now, motion, 2)];
    const hands = poses.map(p => ({ ...p, coasting: false, lastSeen: now, rawKeypoints: p.keypoints, tip: p.keypoints[8], pinchPoint: p.keypoints[8], pinching: false, pinchStrength: 0, grabbing: false } as Hand));
    const surfaces = client.update(hands, now); visual.updateMeshes(surfaces, panel); visual.updateMatrixWorld(true);
    if (i >= hz * 2) {
      for (const p of poses) {
        const s = surfaces.find(s => s.id === p.id), latest = supplied.get(p.id);
        const held = (client as any).held.get(p.id);
        if (s && held?.surface.positions === s.positions) drawn.set(s.positions, held.frame);
        const source = s ? drawn.get(s.positions) : null;
        const pose = source?.hands.find(h => h.id === p.id) ?? latest?.pose;
        const ageMs = source ? now - source.sampleMs : latest ? now - latest.at : null;
        const residualM = pose ? meshMotion(pose, p)?.residualM ?? null : null;
        const attachmentErrorM = s && pose ? new THREE.Vector3(...pose.keypoints[0]).applyMatrix4(new THREE.Matrix4().fromArray(s.transform!)).distanceTo(new THREE.Vector3(...p.keypoints[0])) : null;
        rows.push({ at: now, id: p.id, shown: !!s, ageMs, residualM, attachmentErrorM, workerOmitted: omitted.get(p.id) ?? false,
          reason: s ? null : rejectionReason(ageMs, residualM, policy.maxAgeMs, policy.maxResidualM) });
      }
    }
  }
  closed = true; client.close(); for (const e of scheduled) e.callback(); await flush(); visual.disposeMeshes();
  return { motion, hz, policy, profile, omissions, warmupSeconds: 2, measuredSeconds: seconds, virtualClock: true,
    ...summarizeMotion(rows), workerOmissionFraction: workerOmissions / workerHands, roundTripMs: percentiles(roundTrips), rows };
}
async function main() {
  const arg = (name: string) => process.argv.find(a => a.startsWith(name + '='))?.slice(name.length + 1);
  const output = arg('--out'); if (!output) throw new Error('Explicit --out=<owned task path> required');
  const baseline = arg('--baseline-client');
  const Before = baseline ? (await import(pathToFileURL(path.resolve(baseline)).href)).HandMeshClient : null;
  const measured = arg('--transport') ? JSON.parse(await fs.readFile(arg('--transport')!, 'utf8')) : null;
  const results = [];
  for (const hz of [60, 30]) for (const motion of ['still', 'normal', 'fast', 'articulation-stress'] as Motion[]) {
    const profile = (arg('--profile') ?? 'heavy') as TimingProfile, omissions = arg('--omissions') ?? 'none';
    const latency = measured?.httpRows?.filter((r: any) => r.policy === 'app-before' && r.motion === motion).map((r: any) => r.bodyMs);
    if (Before) for (const policy of legacyPolicies) results.push(await measureRetention(Before, motion, hz, policy, profile, omissions, latency));
    results.push(await measureRetention(HandMeshClient, motion, hz, { label: 'shared', maxAgeMs: MESH_RETENTION_POLICY.maxAgeMs, maxResidualM: MESH_RETENTION_POLICY.maxResidualM }, profile, omissions, latency));
  }
  await fs.writeFile(output, JSON.stringify({ method: 'actual client/codec/visual; virtual clock with measured HTTP body replay or explicitly assumed transport; no scanout/anatomical fit claim', verticesPerHand: surfaceFor(poseAt(0, 'still')).positions.length / 3, results }, null, 2));
  console.log(JSON.stringify(results.map(({ rows, ...summary }) => summary), null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();
