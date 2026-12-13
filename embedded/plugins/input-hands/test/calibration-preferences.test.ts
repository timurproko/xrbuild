import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import http from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createCalibrationTools } from '../samples/hand-tracking/calibration-tools.mjs';
import { recordingStorePlugin } from '../samples/hand-tracking/recording-store.mjs';
import { inputFixture } from '../samples/hand-tracking/test/calibration-helpers.ts';
import { fitSpatialCalibration, exportSpatialCalibration } from '../samples/hand-tracking/src/live/multiview/calibration.ts';
const key = 'handtracking.fusion-calibrations.v1';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
async function fixture(t: any, run: (base: string, root: string, file: string) => Promise<void>) {
  const root = await temporaryDirectory(t, { prefix: 'calibration-storage' });
  const file = path.join(root, 'config/plugins/input-hands/preferences.json'); await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify({ version: 1, owner: 'input-hands', values: { 'handtracking.capture-preferences.v1': '{"keep":"original"}', [key]: '{"version":1,"values":[]}' } }));
  const context = { core: process.env.XRB_CORE ?? path.join(root, 'core'), workspace: root }, tools = await createCalibrationTools(context);
  const handlers: any[] = [];
  recordingStorePlugin(context).configureServer({ middlewares: { use(handler: any) { handlers.push(handler); } } });
  const server = http.createServer(async (req, res) => {
    try { if (!await tools.handle(req, res)) await handlers[0](req, res, () => res.writeHead(404).end()); }
    catch (error) { res.writeHead(500).end(String(error)); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  try { await run(`http://127.0.0.1:${port}`, root, file); }
  finally { await tools.close(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}
const inventory = async () => JSON.stringify({ version: 1, values: [await exportSpatialCalibration(await fitSpatialCalibration(inputFixture())).text()] });
const put = (base: string, revision: string, value: string, k = key) => fetch(base + '/api/calibration/preferences', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision, key: k, value }) });
test('qualified saves preserve the existing key, envelope and unrelated preferences; stale writes fail', async t => {
  await fixture(t, async (base, _root, file) => {
    const before = await fetch(base + '/api/calibration/preferences').then(r => r.json()), value = await inventory();
    assert.equal((await put(base, before.revision, value)).status, 200);
    const bytes = await fs.readFile(file, 'utf8'), saved = JSON.parse(bytes);
    assert.equal(saved.owner, 'input-hands'); assert.equal(saved.version, 1); assert.equal(saved.values[key], value); assert.equal(saved.values['handtracking.capture-preferences.v1'], '{"keep":"original"}');
    assert.equal((await put(base, before.revision, value)).status, 409); assert.equal(await fs.readFile(file, 'utf8'), bytes);
    assert.equal((await put(base, before.revision, '{}', 'handtracking.capture-preferences.v1')).status, 400); assert.equal(await fs.readFile(file, 'utf8'), bytes);
  });
});
test('combined preferences byte budget refuses an eighth valid result without replacing a readable file', async t => {
  await fixture(t, async (base, _root, file) => {
    const records: string[] = [];
    for (let n = 0; n < 8; n++) {
      const input = inputFixture(); input.evidence.description = `Valid setup ${n}`;
      input.targets = Array.from({ length: 64 }, (_, i) => ({ ...input.targets[i % 9], id: `target_${i}` }));
      const result = await fitSpatialCalibration(input); assert.equal(result.spatialQualified, true);
      records.push(await exportSpatialCalibration(result).text());
    }
    const other = 'handtracking.capture-preferences.v1', limit = 768 * 1024;
    const envelope = { version: 1, owner: 'input-hands', values: { [key]: JSON.stringify({ version: 1, values: records.slice(0, 7) }), [other]: JSON.stringify({ padding: '' }) } };
    const paddingBytes = limit - 256 - Buffer.byteLength(JSON.stringify(envelope));
    // A multibyte unrelated value also catches a mistaken UTF-16 string-length check.
    envelope.values[other] = JSON.stringify({ padding: 'é'.repeat(Math.floor(paddingBytes / 2)) });
    assert.ok(Object.values(envelope.values).every(value => value.length <= 524288));
    const original = JSON.stringify(envelope); assert.ok(Buffer.byteLength(original) <= limit);
    await fs.writeFile(file, original);
    const before = await fetch(base + '/api/calibration/preferences'); assert.equal(before.status, 200);
    const snapshot = await before.json(), value = JSON.stringify({ version: 1, values: [records[7], ...records.slice(0, 7)] });
    const replacement = JSON.stringify({ ...envelope, values: { ...envelope.values, [key]: value } });
    assert.ok(value.length <= 524288); assert.ok(Buffer.byteLength(replacement) > limit); assert.ok(replacement.length < limit);
    const response = await put(base, snapshot.revision, value); assert.equal(response.status, 400);
    const failure = await response.json();
    assert.ok((await fs.readFile(file)).equals(Buffer.from(original)), 'Rejected save must preserve the original preferences bytes');
    assert.match(failure.error, /preferences.*768 KiB/i);
    const after = await fetch(base + '/api/calibration/preferences'); assert.equal(after.status, 200);
    assert.deepEqual(await after.json(), snapshot);
    const hands = await fetch(base + '/api/hands/tools/preferences'); assert.equal(hands.status, 200); assert.deepEqual(await hands.json(), snapshot);
    assert.deepEqual((await fs.readdir(path.dirname(file))).sort(), ['preferences.json']);
    // The same revision is still usable for an in-budget retry; no partial write or stale lock remains.
    assert.equal((await put(base, snapshot.revision, envelope.values[key])).status, 200);
  });
});
test('corrupt, busy and shared-file preferences are preserved without reset or false success', async t => {
  for (const mode of ['corrupt', 'busy', 'shared']) await fixture(t, async (base, root, file) => {
    const before = await fetch(base + '/api/calibration/preferences').then(r => r.json()), value = await inventory();
    if (mode === 'corrupt') await fs.writeFile(file, '{not valid');
    if (mode === 'busy') await fs.writeFile(path.join(path.dirname(file), 'preferences.lock'), 'owned elsewhere');
    if (mode === 'shared') await fs.link(file, path.join(root, 'shared-preferences.json'));
    const bytes = await fs.readFile(file, 'utf8'), response = await put(base, before.revision, value);
    assert.equal(response.status, mode === 'busy' ? 409 : 400); assert.equal(await fs.readFile(file, 'utf8'), bytes);
    if (mode !== 'busy') assert.equal((await fetch(base + '/api/calibration/preferences')).status, 400);
  });
});
test('forged and provisional results cannot be saved as qualified', async t => {
  await fixture(t, async (base, _root, file) => {
    const before = await fetch(base + '/api/calibration/preferences').then(r => r.json()), bytes = await fs.readFile(file, 'utf8');
    const result = await fitSpatialCalibration(inputFixture()), forged = JSON.parse(await exportSpatialCalibration(result).text()); forged.bToA.translationMeters.x += .1;
    const provisionalInput = inputFixture(); provisionalInput.evidence.referenceUncertaintyM = null;
    const provisional = await exportSpatialCalibration(await fitSpatialCalibration(provisionalInput)).text();
    for (const scalar of [JSON.stringify(forged), provisional]) assert.equal((await put(base, before.revision, JSON.stringify({ version: 1, values: [scalar] }))).status, 400);
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  });
});
// Core owner discovery remains in the panel's calibration-storage suite.
