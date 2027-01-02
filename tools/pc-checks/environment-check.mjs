import { MODE_LANES, summarize } from './mode-matrix.mjs';
import { sampleHold } from './mode-lane.mjs';

const variants = [{ id: 'color', label: 'Color' }, { id: 'studio', label: 'HDR Studio' }];
const same = (state, run, owner) => state.projectId === run.project.id && state.startedMs === owner.startedMs && state.phase === 'running'
  && state.headset?.frameReady && state.headset.frameDocument === owner.document && state.headset.environmentSession === owner.session;
const reading = row => row.frames ? summarize([], row.frames) : null;

export function environmentResults(rows, packages) {
  const lines = ['Environment comparison: Color and HDR Studio, one Quest session per variant.'];
  for (const [name, id] of [['Color', 'color'], ['HDR Studio', 'hdr']]) {
    const pack = packages?.[id];
    lines.push(`${name} package: ${Number.isFinite(pack?.bytes) ? `${pack.bytes} bytes` : 'missing'}.`);
  }
  if (Number.isFinite(packages?.color?.bytes) && Number.isFinite(packages?.hdr?.bytes)) lines.push(`Package delta: ${packages.hdr.bytes - packages.color.bytes} bytes.`);
  for (const variant of variants) {
    const row = rows.find(item => item.id === variant.id), summary = row && reading(row);
    lines.push(`${variant.label}: launch to first observed frame ${Number.isFinite(row?.launchMs) ? `${row.launchMs} ms` : 'missing'}; frame time ${summary ? `p50 ${summary.p50.toFixed(1)} ms, p95 ${summary.p95.toFixed(1)} ms, p99 ${summary.p99.toFixed(1)} ms (${summary.count} frames)` : 'missing'}${variant.id === 'studio' ? `; HDR load ${Number.isFinite(row?.loadMs) ? `${row.loadMs} ms` : 'missing'}` : ''}.`);
    if (row?.look) lines.push(`${variant.label} look: ${row.look}.`);
  }
  return lines;
}

export async function environmentCheck(run, options, { step, begin, withRelaunch, ask, answer, signal, sample = sampleHold }) {
  const packages = options.prepared?.environmentPackages;
  if (!packages?.color || !packages.hdr) throw new Error('Both Environment packages must be built in Prerequisites.');
  const rows = [], missing = [], faults = [];
  if (begin(options, 'compare')) for (const variant of variants) {
    signal?.throwIfAborted();
    step(`Environment: ${variant.label}`);
    const lane = MODE_LANES[0];
    let frames = null, loadMs = null, look = null, owner = null;
    const row = await withRelaunch(run, () => run.runHeadsetLane(lane, 8, step, {
      launch: { testEnvironment: variant.id }, offHead: true, targets: ['vr'],
      during: async (mode, _phase, next) => {
        if (mode !== 'vr') return;
        const initial = await run.state();
        owner = { startedMs: run.startedMs, document: initial.headset?.frameDocument, session: initial.headset?.environmentSession };
        if (!owner.document || !Number.isInteger(owner.session) || !same(initial, run, owner)) throw new Error('The headset session changed before sampling.');
        ({ frames } = await sample(run, owner.document, 8, next, 'Reading the result.', owner.session));
        const after = await run.state();
        if (!same(after, run, owner)) throw new Error('The headset session changed while sampling.');
        loadMs = after.headset.environmentLoadMs ?? null;
        if (variant.id === 'studio' && answer && !next.moved()) {
          run.wear?.begin();
          try { look = await ask('Put on the headset. Is HDR visible in both eyes?', ['Yes', 'No', 'Could not tell']); }
          finally { run.wear?.end(); }
          if (!same(await run.state(), run, owner)) look = null;
        }
      },
    }));
    rows.push({ id: variant.id, launchMs: row.drawn ? row.launchMs : null, frames, loadMs, look });
    if (row.skipped || !row.drawn || !row.stillRunning || row.movedOn) missing.push(`${variant.label}: the headset session was not measured.`);
    if (!reading({ frames })) missing.push(`${variant.label}: frame times missing.`);
    if (variant.id === 'studio' && !Number.isFinite(loadMs)) missing.push('HDR load time missing.');
    if (look === 'No') faults.push(`${variant.label}: not visible in both eyes.`);
    if (variant.id === 'studio' && (!look || look === 'Could not tell')) missing.push('HDR visual check missing.');
    if (row.movedOn || signal?.aborted) break;
  }
  if (rows.length < variants.length) missing.push('Both variants were not measured.');
  return { phases: [], results: environmentResults(rows, packages), faults, missing };
}
