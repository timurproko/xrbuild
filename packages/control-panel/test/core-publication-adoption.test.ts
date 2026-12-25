import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { adoptCorePublications, adoptedPublication, type AdoptionHost } from '../src/core-publication-adoption.ts';
import type { PublicationConfig } from '../src/publication.ts';
import type { Publisher } from '../src/publishers.ts';

// Intent: the captain's xrbuild.dev serves Launcher at the site root and UI Kit at /apps/ui-kit/; the Publish tab must show
// both as live, so each core app takes the identity the site's inventory holds (the inventory read in XR2-671).
const LAUNCHER = '31cb8491-7206-40eb-84b7-76cc72bd8ea4', UI_KIT = 'bc7aeb26-ae20-492e-a5c7-f0d0cd95445e';
const site = [{ id: LAUNCHER, slug: '' }, { id: UI_KIT, slug: 'ui-kit' }];
const minted = (slug: string): PublicationConfig => ({ enabled: true, publisher: 'production-web', id: '67a2ef0a-0000-4000-8000-000000000000', slug, routes: { 'local-test': slug, 'production-web': slug } });

test('an app without a publication takes the site identity at the site route, the Launcher at the root', () => {
  assert.deepEqual(adoptedPublication(undefined, 'production-web', '', site), { enabled: true, publisher: 'production-web', id: LAUNCHER, slug: '', routes: { 'production-web': '' } });
  assert.equal(adoptedPublication(undefined, 'production-web', 'ui-kit', site)?.id, UI_KIT);
});

test('an id the Publish tab minted is replaced and the publisher and other routes stay', () => {
  const next = adoptedPublication(minted('launcher'), 'production-web', '', site)!;
  assert.deepEqual(next, { enabled: true, publisher: 'production-web', id: LAUNCHER, slug: '', routes: { 'local-test': 'launcher', 'production-web': '' } });
  const local = adoptedPublication({ ...minted('launcher'), publisher: 'local-test' }, 'production-web', '', site)!;
  assert.equal(local.publisher, 'local-test');
  assert.equal(local.slug, 'launcher', 'the selected publisher keeps its own route');
  assert.equal(local.id, LAUNCHER);
});

test('nothing is adopted when the site does not serve the route or the app already holds that identity', () => {
  assert.equal(adoptedPublication(undefined, 'production-web', 'ui-kit', [{ id: LAUNCHER, slug: '' }]), null);
  const held = { enabled: true, publisher: 'production-web', id: UI_KIT, slug: 'ui-kit', routes: { 'production-web': 'ui-kit' } };
  assert.equal(adoptedPublication(held, 'production-web', 'ui-kit', site), null);
});

async function host(t: TestContext, inventory: typeof site | Error, apps: Record<string, PublicationConfig | undefined>) {
  const workspace = await temporaryDirectory(t, { prefix: 'core-adoption' });
  const saved: Array<[string, PublicationConfig]> = [];
  const publisher = { name: 'production-web', identities: async () => { if (inventory instanceof Error) throw inventory; return inventory; } } as unknown as Publisher;
  const value: AdoptionHost = {
    workspace, publishers: () => [publisher], log: () => {},
    current: async (id) => id in apps ? { publication: apps[id] } : null,
    save: async (id, publication) => { saved.push([id, publication]); apps[id] = publication; },
  };
  return { value, saved, workspace };
}

test('adoption saves both core apps once, then leaves a later choice alone', async (t) => {
  const h = await host(t, site, { 'bundled:launcher': minted('launcher'), 'bundled:ui-kit': undefined });
  assert.deepEqual(await adoptCorePublications(h.value), ['bundled:launcher', 'bundled:ui-kit']);
  assert.deepEqual(h.saved.map(([id, p]) => [id, p.id, p.slug]), [['bundled:launcher', LAUNCHER, ''], ['bundled:ui-kit', UI_KIT, 'ui-kit']]);
  h.saved.length = 0;
  assert.deepEqual(await adoptCorePublications(h.value), []);
  assert.equal(h.saved.length, 0);
});

test('an unreachable inventory changes nothing and is tried again at the next start', async (t) => {
  const h = await host(t, new Error('offline'), { 'bundled:launcher': undefined, 'bundled:ui-kit': undefined });
  assert.deepEqual(await adoptCorePublications(h.value), []);
  await assert.rejects(fs.stat(path.join(h.workspace, '.xrb', 'state', 'core-publication-adoption.json')));
});
