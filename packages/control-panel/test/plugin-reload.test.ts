import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { closeServices, declaresInPlaceReload, loadedFrom, pluginReloadMode, within, type LoadedService } from '../src/plugin-reload.ts';

const REPO = path.resolve(import.meta.dirname, '../../..');
const service = (name: string, close?: () => unknown): LoadedService => ({ kind: 'publisher', name, owner: 'Fixture', runtimeRoot: '/g', inPlace: true, service: close ? { close } : {} });

test('only an explicit "in-place" declaration opts a package in', () => {
  assert.equal(declaresInPlaceReload({ reload: 'in-place' }), true);
  for (const value of [undefined, null, {}, { reload: true }, { reload: 'In-Place' }, 'in-place']) assert.equal(declaresInPlaceReload(value), false);
});

test('XRB_PLUGIN_RELOAD=restart switches back; anything else keeps in-place', () => {
  assert.equal(pluginReloadMode({}), 'in-place');
  assert.equal(pluginReloadMode({ XRB_PLUGIN_RELOAD: ' Restart ' }), 'restart');
  assert.equal(pluginReloadMode({ XRB_PLUGIN_RELOAD: 'in-place' }), 'in-place');
});

test('a service from a generation is located inside it; one from source is not', () => {
  const plugin = { workspaceRoot: path.join('/core', 'embedded') };
  assert.deepEqual(loadedFrom(plugin, path.join('/core', 'embedded', 'plugins', 'p'), path.join('/ws', 'gen'), { reload: 'in-place' }),
    { runtimeRoot: path.join('/ws', 'gen'), dir: path.join('/ws', 'gen', 'plugins', 'p'), inPlace: true });
  assert.deepEqual(loadedFrom(plugin, path.join('/core', 'embedded', 'plugins', 'p'), null, {}), { runtimeRoot: null, dir: null, inPlace: false });
});

test('closing closes each instance once, in parallel, and names every one that failed or hung', async () => {
  const calls: string[] = [], shared = { close: () => { calls.push('shared'); } };
  assert.equal(await closeServices([service('a', () => { calls.push('a'); }), service('b'), { ...service('c'), service: shared }, { ...service('d'), service: shared }]), null);
  assert.deepEqual(calls.sort(), ['a', 'shared']);
  const started = Date.now();
  const failure = await closeServices([service('slow', () => new Promise(() => {})), service('broken', () => { throw new Error('boom'); }), service('fine', () => {})], 50);
  assert.equal(failure, 'publisher broken (Fixture) did not close: boom; publisher slow (Fixture) did not close: publisher slow close did not finish within 50 ms');
  assert.ok(Date.now() - started < 1_000, 'bounded');
  await assert.rejects(within(new Promise(() => {}), 10, 'x'), /^Error: x did not finish within 10 ms$/);
  await assert.rejects(within(new Promise(() => {}), 2_000, 'y').finally(() => {}), /within 2 s/);
});

test('every bundled plugin package that offers a packager or publisher declares in-place reload', async () => {
  const plugins = path.join(REPO, 'embedded', 'plugins'), undeclared: string[] = [];
  let services = 0;
  const visit = async (dir: string): Promise<void> => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || ['node_modules', 'test', 'build', 'bin'].includes(entry.name)) continue;
      const pkg = path.join(dir, entry.name, 'package.json');
      const xrBuild = await fs.readFile(pkg, 'utf8').then(text => JSON.parse(text).xrBuild, () => undefined);
      if (xrBuild && (xrBuild.packager !== undefined || xrBuild.publisher !== undefined || xrBuild.publishers !== undefined)) {
        services++;
        if (!declaresInPlaceReload(xrBuild)) undeclared.push(path.relative(plugins, pkg));
      }
      await visit(path.join(dir, entry.name));
    }
  };
  await visit(plugins);
  assert.ok(services >= 3, 'the bundled publishers and the headset packager are found');
  // A new bundled service decides explicitly: declare "in-place" once close() releases everything it holds.
  assert.deepEqual(undeclared, []);
});
