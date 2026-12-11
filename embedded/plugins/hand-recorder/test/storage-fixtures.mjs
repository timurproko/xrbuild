import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { SCHEMAS, INPUT_LIMITS } from '../input-format.mjs';
export const ID = '11111111-1111-4111-8111-111111111111';
export function track(kind = 'hands', trackId = kind) {
  return { trackId, kind, schema: { id: SCHEMAS[kind], version: 1 }, source: { owner: 'core:fixture', id: kind, sourceEpoch: 'source-1', trackEpoch: 'track-1' }, capture: { stage: 'fixture', fidelity: 'synthetic' }, units: { hands: 'panel-metres:x-right,y-up,z-viewer', mouse: 'normalized-surface', keyboard: 'utf16' }[kind], clock: { domain: 'fixture-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] }, initialState: { known: false }, bounds: { eventBytes: { hands: INPUT_LIMITS.eventBytes, mouse: 16384, keyboard: 131072 }[kind], stateItems: 256, textBytes: kind === 'keyboard' ? 65536 : 0 } };
}
export function sample(sequence = 1, offset = 0) {
  return { sequence, captureTimeMs: 1000 + offset, publishTimeMs: 1000 + offset, frame: { type: 2, version: 2, seq: sequence, captureTimeMs: 1000 + offset, hostTimeMs: 1000 + offset, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands: [] } };
}
export function event(t = track(), offset = 0, sequence = 1, clipSequence = sequence, data = null) {
  data ??= t.kind === 'hands' ? { type: 'publication', sample: sample(sequence, offset) } : t.kind === 'mouse' ? { type: 'move', pointerId: 1, button: -1, buttons: 0, modifiers: 0, mode: 'absolute', x: -0, y: 0.5, viewport: { width: 800, height: 600, scale: 1, generation: 1 } } : { type: 'text', transactionId: 'edit-' + sequence, transactionSequence: sequence, phase: 'commit', route: 'committed-edit', text: 'a\n文字', inputType: 'insertText', isComposing: false };
  return { trackId: t.trackId, trackSequence: sequence, clipSequence, offsetMs: offset, sourceSequence: sequence, clocks: { captureMs: t.kind === 'hands' ? 1000 + offset : null, publishMs: 1000 + offset, arrivalMs: 1000 + offset }, uncertaintyMs: 0, origin: 'physical', data };
}
export function header(durationMs = 1000, complete = true) { return { kind: 'xrbuild-input-session', version: 3, id: ID, createdUtc: '2026-12-11T12:00:00.000Z', durationMs, complete, stopReason: complete ? 'user' : 'recovered-prefix', integrity: { endMs: durationMs, reason: complete ? null : 'recovered-prefix' }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 100 } }; }
export async function scratch(t) { const root = process.env.XRB_TEST_ROOT ?? path.join(os.tmpdir(), 'input-recorder-tests'); await fs.mkdir(root, { recursive: true }); const home = await fs.mkdtemp(path.join(root, 'storage-')); t.after(() => fs.rm(home, { recursive: true, force: true })); return home; }
