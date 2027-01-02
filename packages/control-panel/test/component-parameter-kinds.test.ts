import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parameterKindsFixture, KINDS } from './component-parameter-kinds.fixture.ts';

const save = (f: Awaited<ReturnType<typeof parameterKindsFixture>>, p: any, values: Record<string, string>) =>
  f.request('PUT', `/api/projects/launcher/manifest`, { manifest: { ...p.manifest, componentSettings: { [KINDS]: values } }, mtimeMs: p.manifestMtimeMs });

test('a toggle, a several-of and a lock are saved as strings in the manifest and read back as the app gets them', async t => {
  const f = await parameterKindsFixture(t);
  const saved = await save(f, await f.get(), { quiet: 'off', languages: 'ru|uk', device: 'cpu', early: 'on' });
  assert.equal(saved.status, 200);
  assert.deepEqual((await f.get()).manifest.componentSettings[KINDS], { quiet: 'off', languages: 'ru|uk', device: 'cpu', early: 'on' });
});

test('a microphone choice is saved by name and only the system default or a named device is accepted', async t => {
  const f = await parameterKindsFixture(t);
  const bad = async (microphone: string) => (await save(f, await f.get(), { microphone })).status;
  assert.equal(await bad('device:Desk USB'), 200);
  assert.equal((await f.get()).manifest.componentSettings[KINDS].microphone, 'device:Desk USB');
  assert.equal(await bad('default'), 200);
  assert.equal(await bad('Desk USB'), 400, 'a name needs its device: prefix');
  assert.equal(await bad('device:'), 400, 'a device has a name');
  assert.equal(await bad(`device:${'x'.repeat(161)}`), 400, 'a name is at most 160 characters');
});

test('a value a toggle or a several-of cannot hold is refused', async t => {
  const f = await parameterKindsFixture(t);
  const bad = async (values: Record<string, string>) => (await save(f, await f.get(), values)).status;
  assert.equal(await bad({ quiet: 'maybe' }), 400, 'a toggle is on or off');
  assert.equal(await bad({ languages: 'en|fr' }), 400, 'every chosen value must be an option');
  assert.equal(await bad({ understanding: 'x' }), 400, 'a heading holds no value');
});

test('while the app runs, a next-start setting keeps its value and the others change live', async t => {
  const f = await parameterKindsFixture(t), panel = f.server.panel as any;
  const startedMs = 1000;
  t.mock.getter(panel.runner, 'busy', () => true);
  t.mock.getter(panel.runner, 'projectId', () => 'launcher');
  t.mock.method(panel.runner, 'state', () => ({ projectId: 'launcher', startedMs, phase: 'running' }));
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher' };
  const live = (values: Record<string, string>) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: startedMs, componentSettings: { [KINDS]: values } });

  const refused = await live({ device: 'cpu' });
  assert.equal(refused.status, 400);
  assert.deepEqual(refused.json.fields.map((field: { field: string }) => field.field), [`componentSettings.${KINDS}.device`]);
  assert.equal((await live({ early: 'on' })).status, 400, 'a locked toggle is held too');

  const endpoint = '/api/component-settings?project=launcher&route=/preview/launcher/&token=token&session=session';
  assert.equal((await live({ spoken: 'ru' })).status, 200);
  assert.equal((await f.request('GET', endpoint)).json[KINDS].spoken, 'ru');
  assert.equal((await live({ device: 'gpu', quiet: 'off', languages: 'uk', spoken: 'ru' })).status, 200, 'the same value of a locked setting passes with an unlocked change');
  // Russian is no longer chosen, so the run gets Spoken language's default rather than a language that is off.
  assert.deepEqual((await f.request('GET', endpoint)).json[KINDS], { quiet: 'off', languages: 'uk', spoken: 'auto', device: 'gpu', early: 'off', microphone: 'default' });
});
