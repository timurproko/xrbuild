// Intent: the quick set of the voice run keeps every case that passed passing, spoken from the committed clips and typed,
// on the mounted Gift Workshop. A known fault that starts to pass is reported, not failed: quick.mjs then records it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUICK } from './voice-run/quick.mjs';
import { runVoice } from './voice-run/run.mjs';

if (!process.env.XRB_CORE) throw new Error('Tests require XRB_CORE');

test('the quick voice run keeps each case that passed passing', async t => {
  const { results } = await runVoice({ quick: true, clips: true, set: 'tuning', write: false, log: () => {} });
  assert.equal(results.length, QUICK.length * 2, 'every quick case ran spoken and typed');
  const known = new Map(QUICK.map(q => [q.id, q]));
  const worse = results.filter(r => known.get(r.id)[r.mode] === 'pass' && !r.pass);
  for (const r of results.filter(r => known.get(r.id)[r.mode] === 'fail')) t.diagnostic(r.pass ? `${r.id} (${r.mode}) passes now: mark it pass in quick.mjs` : `${r.id} (${r.mode}) still fails, a known fault: ${known.get(r.id).cause}`);
  assert.deepEqual(worse.map(r => `${r.id} (${r.mode}): ${r.stage}; heard ${JSON.stringify((r.heard ?? []).map(h => h.text))}; chose ${JSON.stringify(r.chosen)}; ${JSON.stringify(r.diff)}${r.error ? `\n${r.error}` : ''}`), []);
});
