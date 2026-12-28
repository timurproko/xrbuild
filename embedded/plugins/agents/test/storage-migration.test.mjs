import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createAgents } from '../src/service.mjs';
import { fakeCredentials, GOOD_KEY, tempFolder } from './standin.mjs';

const pc = 'this-pc', cloud = 'cloudflare';
const target = key => `xr-build/agents/key/openai${key === 'default' ? '' : `/${key}`}`;
const record = id => ({ secretId: `secret-${id}`, configId: `config-${id}`, name: `Cloud ${id}` });

async function fixture(t, { selected, waiting, local = [], remote = [], listed = [...new Set([...local, ...remote])], off = false }) {
  const workspace = await tempFolder(t, 'agents-migrate');
  const file = path.join(workspace, 'config', 'plugins', 'agents', 'state.json');
  const backup = path.join(path.dirname(file), 'state.before-storage-split.json');
  const source = { version: 1, storage: { selected, moveFromThisPc: waiting, cloudflare: { gatewayId: 'old-gateway', secrets: Object.fromEntries(remote.map(id => [`openai:${id}`, record(id)])) } },
    providers: [{ id: 'openai', enabled: !off, models: ['old-model'], defaultModel: 'old-model', keys: listed.map(id => ({ id, name: `Saved ${id}`, enabled: !off })) }],
    usage: { '2026-12': { providers: { openai: 12 }, keys: { 'openai:default': 12 }, apps: { display: 12 } } } };
  const credentials = fakeCredentials();
  for (const id of local) credentials.map.set(target(id), GOOD_KEY);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const original = JSON.stringify(source);
  await fs.writeFile(file, original);
  let requested = 0, credentialWrites = 0;
  const args = { workspace, credentials: { get: name => credentials.get(name), set: () => { credentialWrites++; }, delete: () => { credentialWrites++; } },
    now: () => Date.UTC(2026, 11, 24), fetch: () => { requested++; throw new Error('Migration must work offline'); } };
  const verifyNoSideEffects = () => { assert.equal(requested, 0); assert.equal(credentialWrites, 0); };
  return { args, credentials, file, backup, original, verifyNoSideEffects };
}

for (const sample of [
  { name: 'local only', selected: pc, local: ['default'], defaultStorage: pc },
  { name: 'Cloudflare only while signed out', selected: cloud, remote: ['default'], defaultStorage: cloud },
  { name: 'waiting to move', selected: cloud, waiting: true, local: ['default'], defaultStorage: pc },
  { name: 'mixed, with an explicit key in the other store', selected: cloud, local: ['local'], remote: ['default'], defaultStorage: cloud },
  { name: 'interrupted move after copying one alias', selected: cloud, waiting: true, local: ['default', 'waiting'], remote: ['default', 'moved'], defaultStorage: pc },
  { name: 'Cloudflare records detached while signed out', selected: pc, local: ['default'], remote: ['offsite'], listed: ['default'], defaultStorage: pc, off: true },
]) test(`migration: ${sample.name}; reopening is idempotent and offline`, async t => {
  const { args, file, backup, verifyNoSideEffects } = await fixture(t, sample);
  let migrated, snapshot;
  for (let i = 0; i < 2; i++) {
    const service = await createAgents(args);
    try {
      const [local, remote] = await Promise.all([service.request('state', 'GET'), service.request('state/cloudflare', 'GET')]);
      const localIds = local.providers.flatMap(provider => provider.keys.map(key => key.id));
      const aliases = remote.providers.flatMap(provider => provider.keys.map(key => key.id));
      assert.deepEqual(aliases, sample.remote ?? []);
      assert.deepEqual(localIds, (sample.local ?? []).map(id => aliases.includes(id) ? `pc-${id}` : id));
      assert.equal(remote.storage.state, 'signed-out');
      assert.equal((await service.agents.legacyChoice('openai', '')).storage, sample.defaultStorage);
      for (const id of sample.local ?? []) assert.deepEqual(await service.agents.legacyChoice('openai', id), { storage: pc, key: aliases.includes(id) ? `pc-${id}` : id });
      for (const id of aliases.filter(id => !sample.local?.includes(id))) assert.deepEqual(await service.agents.legacyChoice('openai', id), { storage: cloud, key: id });
      if (sample.off) assert.ok([...local.providers, ...remote.providers].every(provider => provider.keys.every(key => !key.enabled)));
      const bytes = await fs.readFile(file, 'utf8'), old = await fs.readFile(backup, 'utf8');
      assert.equal(bytes.includes(GOOD_KEY) || old.includes(GOOD_KEY), false);
      assert.equal(JSON.parse(old).version, 1);
      assert.equal(JSON.parse(bytes).version, 2);
      if (i) { assert.equal(bytes === migrated, true); assert.equal(old === snapshot, true); }
      migrated = bytes; snapshot = old;
    } finally { await service.close(); }
  }
  verifyNoSideEffects();
});

test('a failed Credential Manager read leaves the original intact and migration retries', async t => {
  const { args, file, backup, original, verifyNoSideEffects } = await fixture(t, { selected: pc, local: ['default'] });
  const get = args.credentials.get;
  let broken = true;
  args.credentials.get = name => { if (broken && name === target('default')) throw new Error('fixture busy'); return get(name); };
  const service = await createAgents(args);
  t.after(() => service.close());
  await assert.rejects(service.request('state', 'GET'), /Credential Manager could not check/);
  assert.equal((await fs.readFile(file, 'utf8')) === original, true);
  await assert.rejects(fs.stat(backup), { code: 'ENOENT' });
  broken = false;
  assert.equal((await service.request('state', 'GET')).providers[0].keys[0].id, 'default');
  verifyNoSideEffects();
});
