import assert from 'node:assert/strict';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestPreparation, type PreparationPorts } from '../src/debug-test-preparation.ts';

test('the matching Color and HDR packages are prepared before Play and expire with build inputs', async t => {
  const folder = await temporaryDirectory(t, { prefix: 'environment-preparation' });
  let inputs = 'one'; const calls: string[] = [];
  const ports = { folder, digest: async () => 'source', packageInputs: async () => inputs,
    sha256: async () => 'hash', job: async (_title: string, work: (log: (line: string) => void, signal: AbortSignal) => Promise<void>) => { await work(() => {}, new AbortController().signal); return {} as never; },
    buildEnvironment: async (_app: string, source: string, pair: string, variant: string) => { calls.push(variant); return { source, pair, apk: variant, sha256: 'hash', bytes: 42 }; },
  } as unknown as PreparationPorts;
  const prep = new TestPreparation(ports), selection = { check: 'environment', platform: 'headset', part: 'all', app: 'sample' };
  await prep.start('environment-color-package', selection);
  await prep.start('environment-hdr-package', selection);
  assert.deepEqual(calls, ['color', 'hdr']);
  assert.deepEqual((await prep.rows(selection)).slice(1).map(row => row.state), ['ready', 'ready']);
  inputs = 'two';
  assert.deepEqual((await prep.rows(selection, true)).slice(1).map(row => row.state), ['missing', 'missing']);
});

test('cancelling preparation cancels the owned build and waits before deleting its copy', async () => {
  const { buildEnvironmentPackage } = await import('../src/environment-preparation.ts');
  const controller = new AbortController(), events: string[] = [];
  const request = async (_port: number, method: string, route: string) => {
    if (route.endsWith('/duplicate')) return { id: 'copy' };
    if (route.endsWith('/delete')) { events.push('delete'); return {}; }
    if (route.endsWith('/portable-run/build')) return { receipt: {} };
    if (route.endsWith('/portable-run') && method === 'GET') return { platform: 'headset', values: {}, workingRevision: 1 };
    if (route.endsWith('/copy')) return { manifest: { plugins: {} }, manifestMtimeMs: 1 };
    return {};
  };
  const ports = { port: 1, workspace: 'unused', request, findProject: async () => ({}), digest: async () => 'source',
    build: async () => ({ id: 'job' }), jobs: { cancel: () => { events.push('cancel'); }, wait: async () => { controller.abort(); events.push('finished'); return { state: 'cancelled' }; } } };
  await assert.rejects(buildEnvironmentPackage(ports as never, 'app', 'source', 'pair', 'color', () => {}, controller.signal));
  assert.deepEqual(events, ['cancel', 'finished', 'delete']);
});
