// The WebXR Hands check (Debug Tests only; docs/pc-checks.md): on a Browser or Headset run it compares what the Recorder
// offers for Hands (the source's state and, when refused, its reason), records a short take, reads it back, then ends the run
// in the middle of a second take. One log line per case; no addresses, ports or serials.
import { randomUUID } from 'node:crypto';

const RECORDER = '/api/panel-extensions/bundled%3Ahand-recorder/';
const share = frames => {
  const joints = frames.flatMap(frame => frame.hands.flatMap(hand => hand.k));
  return joints.length ? Math.round(100 * joints.filter(Boolean).length / joints.length) : null;
};

export async function webxrHandsCheck(run, { step, api, sleep, move, platform = 'browser' }) {
  const results = [], state = () => api(run.port, 'GET', RECORDER + 'state');
  const label = platform === 'headset' ? 'Headset' : 'Browser';
  step(`reading what the Recorder offers for Hands on the ${label} run.`);
  const before = await state();
  const target = before.capture?.targets?.[0];
  if (!target) return { phases: [], results: [`${label}: the Recorder lists no running app to record.`] };
  if (target.platform && target.platform !== platform) results.push(`${label}: the run reports ${target.platform}, not ${platform}; the take is stamped with what the run reports.`);
  const reason = target.groups?.hands;
  if (reason === undefined || reason !== '') {
    results.push(`${label}: Hands refused: ${String(reason || target.reason || 'no reason given').replace(/\.$/, '')}. No recording was started and no device was used.`);
    return { phases: [], results };
  }
  step(`recording ${label} Hands for 5 seconds. ${move}`);
  await api(run.port, 'POST', RECORDER + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await sleep(5000);
  const active = (await state()).capture?.take;
  if (!active) { results.push(`${label}: the recording ended before it was stopped.`); return { phases: [], results }; }
  await api(run.port, 'POST', RECORDER + 'capture-stop', { takeId: active.id });
  const take = await listed(state, sleep, active.id);
  if (!take) { results.push(`${label}: the recording was not listed after it stopped.`); return { phases: [], results }; }
  results.push(await described(run, api, label, take, 'stopped by the person'));
  step(`ending the ${label} run in the middle of a second recording.`);
  const again = (await state()).capture?.targets?.[0];
  if (!again || again.groups?.hands !== '') { results.push(`${label}: a second recording was not offered (${again?.groups?.hands || again?.reason || 'no target'}).`); return { phases: [], results }; }
  await api(run.port, 'POST', RECORDER + 'capture-start', { commandId: randomUUID(), headerId: again.headerId, targetEpoch: again.targetEpoch, only: 'hands' });
  await sleep(3000);
  const second = (await state()).capture?.take;
  await run.stopRun(); run.started = false;
  const ended = second ? await listed(state, sleep, second.id, true) : null;
  results.push(ended ? await described(run, api, label, ended, 'the run ended during the take') : `${label}: ending the run during a take saved no recording.`);
  return { phases: [], results };
}

async function listed(state, sleep, id, tolerant = false) {
  for (let i = 0; i < 20; i++) {
    const found = (await state().catch(error => { if (tolerant) return { entries: [] }; throw error; })).entries.find(entry => entry.id === id);
    if (found) return found;
    await sleep(500);
  }
  return null;
}

async function described(run, api, label, take, how) {
  const skeleton = await api(run.port, 'POST', RECORDER + 'skeleton', { id: take.id }).catch(error => ({ error: error.message }));
  if (skeleton.error) return `${label}: stored ${take.duration} s (${how}), but it could not be opened again (${skeleton.error}).`;
  const valid = share(skeleton.frames);
  return `${label}: stored ${take.duration} s (${how}) as ${(take.kinds ?? []).join(' and ') || 'unknown kind'}${take.platform ? ` on ${take.platform}` : ''}; ${skeleton.frames.length} frames read back, ${valid === null ? 'no hand seen' : `${valid}% of joints valid`}. Replay stays in the viewer.`;
}
