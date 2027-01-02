// Intent: a Debug Test that needs a current host, hand tracker, camera recorder, bench:hands command, Ascendis build,
// Smoothing or a kept Camera recording lists it under Prerequisites before Play, with Rebuild or Update for a build, and
// the start reads it again: Play never starts a test whose build or recording its steps would stop on.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive } from '../src/debug-test-archive.ts';
import type { BuildPorts, HostBuilds } from '../src/debug-test-builds.ts';
import { DebugTests } from '../src/debug-tests.ts';
import { HttpError, sendJson } from '../src/http.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckIO, executeCheck } from '@xr-build/pc-checks/engine';
import type { TestPrerequisites } from '../ui/shared/models/debug-tests.ts';

const USAGE = ['Usage: bench:hands <command>', '  turn      one recorded turn', '               --wait on|off [--timeout-seconds <n>]', '  turn-report <case.json> <case.json>', '  fresh     a fresh capture', '  sweep     every engine [--latency-variants]', '               [--variants raw,baseline,...] [--timeout-seconds <n>]', '  sweep-report <case.json>...'];

type Check = (options: Parameters<typeof executeCheck>[0], io: CheckIO) => Promise<void>;

async function debugTests(t: TestContext, builds: Partial<BuildPorts> & { workspace: string }, check: Check = async () => {}) {
  const archive = new TestArchive(await temporaryDirectory(t, { prefix: 'debug-test-builds' })), port = await freePort();
  let started = 0;
  const ports = { host: async () => ({ exists: true, plugins: [] }), benchUsage: async () => ({ code: 0, lines: USAGE }), smoothing: async () => true, ...builds };
  const tests = new DebugTests({ core: REPO, port, archive, busy: () => false, changed: () => {}, log: () => {}, available: async () => true, hold: () => () => {}, builds: ports },
    async (options, io) => { started++; await check(options, io); return { outcome: 'pass', steps: [] } as never; });
  const server = createHttpServer((req, res) => void tests.handle(req, res, req.url ?? '').catch(error => sendJson(res, error instanceof HttpError ? error.status : 500, { error: error instanceof Error ? error.message : String(error) })));
  await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve));
  // A run started here still writes into the archive as it ends, so it is closed before the archive folder is removed.
  onTeardown(t, async () => { await tests.close(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const post = async (route: string, body: object) => {
    const response = await fetch(`http://127.0.0.1:${port}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const rows = async (check: string, part = 'all', fresh = false, platform = 'desktop') => { const answer = await post('/prerequisites', { check, platform, part, ...fresh ? { fresh } : {} }); if (!(answer.body as TestPrerequisites).items) throw new Error(JSON.stringify(answer)); return (answer.body as TestPrerequisites).items
    .map(({ id, state, detail, fix }) => [id, state, ...detail ? [detail] : [], ...fix ? [fix] : []]);; };
  return { rows, start: (check: string) => post('/start', { check, platform: 'desktop', part: 'all', app: /^(record|turn|tune)\b/.test(check) ? '' : 'bundled:launcher' }), started: () => started };
}

/** A workspace with what the camera tests need built: bench:hands, the tracker's recorder and Ascendis's build. */
async function builtWorkspace(t: TestContext) {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-test-builds-ws' });
  await fs.writeFile(path.join(workspace, 'package.json'), JSON.stringify({ scripts: { 'bench:hands': 'node bench.mjs' } }));
  await fs.mkdir(path.join(workspace, 'plugins/input-tracker/bin'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'plugins/input-tracker/bin/input-tracker-bench.exe'), '');
  await fs.mkdir(path.join(workspace, 'projects/apps/ascendis/dist'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/apps/ascendis/dist/index.html'), '');
  return workspace;
}

test('a stale hand tracker is a Rebuild row, and the start refuses the test until it is rebuilt', async t => {
  let host: HostBuilds = { exists: true, plugins: [{ dir: 'input-tracker', built: true, outdated: true }] };
  const { rows, start, started } = await debugTests(t, { workspace: await builtWorkspace(t), host: async () => host });
  assert.deepEqual(await rows('cameraview'), [['host', 'ready'], ['hand-tracker', 'missing', 'Older than its source', 'rebuild']]);
  assert.deepEqual(await start('cameraview'), { status: 409, body: { error: 'Hand tracker is not ready. Rebuild it under Prerequisites.' } });
  assert.equal(started(), 0);
  host = { exists: false, plugins: [{ dir: 'input-tracker', built: false, outdated: false }] };
  assert.deepEqual(await rows('cameraview'), [['host', 'missing', 'Not built', 'rebuild'], ['hand-tracker', 'missing', 'Not built', 'rebuild']]);
  host = { exists: true, plugins: [{ dir: 'input-tracker', built: true, outdated: false }] };
  assert.deepEqual(await rows('cameraview'), [['host', 'ready'], ['hand-tracker', 'ready']]);
});

test('a camera test lists its recorder, bench:hands and Ascendis, each with the job that makes it ready', async t => {
  const empty = await temporaryDirectory(t, { prefix: 'debug-test-builds-empty' });
  let host: HostBuilds = { exists: true, plugins: [{ dir: 'input-tracker', built: true, outdated: false }] };
  const bare = await debugTests(t, { workspace: empty, host: async () => host });
  // A workspace without them: Update brings bench:hands and the recorder's source; Ascendis is not a workspace app here.
  assert.deepEqual(await bare.rows('turn'), [['host', 'ready'], ['hand-tracker', 'ready'], ['camera-recorder', 'missing', 'Missing', 'update'],
    ['bench-hands', 'missing', 'Not in this workspace', 'update'], ['ascendis', 'blocked', 'Not in this workspace'], ['camera-recording', 'blocked', 'Run Camera recording first']]);
  assert.deepEqual(await bare.rows('record'), [['camera-recorder', 'missing', 'Missing', 'update'], ['bench-hands', 'missing', 'Not in this workspace', 'update']]);
  // A stale tracker's Rebuild also puts its recorder beside it.
  host = { exists: true, plugins: [{ dir: 'input-tracker', built: false, outdated: false }] };
  assert.deepEqual((await bare.rows('record'))[0], ['camera-recorder', 'missing', 'Missing', 'rebuild']);
  await fs.mkdir(path.join(empty, 'projects/apps/ascendis'), { recursive: true });
  assert.deepEqual((await bare.rows('turn')).at(-2), ['ascendis', 'missing', 'Not built', 'rebuild']);
});

test('a replay test waits for a kept Camera recording and is handed the newest one at Play', async t => {
  const handed: (string | undefined)[] = [];
  const { rows, start } = await debugTests(t, { workspace: await builtWorkspace(t), host: async () => ({ exists: true, plugins: [{ dir: 'input-tracker', built: true, outdated: false }] }) },
    async (options, io) => {
      if (options.check !== 'record') { handed.push(options.prepared?.recording); return; }
      io.part?.('capture');
      await fs.mkdir(path.join(options.out, 'pc-check-record-2026-12-30-101500-recording'), { recursive: true });
      await fs.writeFile(path.join(options.out, 'pc-check-record-2026-12-30-101500-recording', 'manifest.json'), '{}');
      io.completed?.('capture');
    });
  const recording = async () => (await rows('turn-cuda')).find(row => row[0] === 'camera-recording');
  assert.deepEqual(await recording(), ['camera-recording', 'blocked', 'Run Camera recording first']);
  assert.deepEqual(await start('turn-cuda'), { status: 409, body: { error: 'Camera recording is not ready: Run Camera recording first.' } });
  assert.equal((await start('record')).status, 202);
  for (let i = 0; i < 100 && (await recording())?.[1] !== 'ready'; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(await recording(), ['camera-recording', 'ready']);
  // The recording run may still be finishing, and a start is refused until it has.
  for (let i = 0; i < 100 && (await start('turn-cuda')).status !== 202; i++) await new Promise(resolve => setTimeout(resolve, 50));
  for (let i = 0; i < 100 && !handed.length; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(path.basename(handed[0] ?? ''), 'pc-check-record-2026-12-30-101500-recording');
  assert.equal((await fs.readdir(handed[0]!)).includes('manifest.json'), true);
});

test('bench:hands names a missing command, is read once a minute, and read again at the start', async t => {
  let lines = USAGE.slice(0, 1), reads = 0;
  const { rows, start } = await debugTests(t, { workspace: await builtWorkspace(t), host: async () => ({ exists: true, plugins: [{ dir: 'input-tracker', built: true, outdated: false }] }),
    benchUsage: async () => { reads++; return { code: 0, lines }; } });
  const bench = async (check: string, part = 'all', fresh = false) => (await rows(check, part, fresh)).find(row => row[0] === 'bench-hands');
  assert.deepEqual(await bench('turn'), ['bench-hands', 'missing', 'No turn command', 'update']);
  lines = USAGE;
  assert.deepEqual(await bench('turn'), ['bench-hands', 'missing', 'No turn command', 'update'], 'kept for a minute');
  assert.equal(reads, 1);
  assert.deepEqual(await bench('turn', 'all', true), ['bench-hands', 'ready'], 'a fresh read after Update');
  assert.equal(reads, 2);
  lines = USAGE.slice(0, 5);
  assert.deepEqual(await start('tune-sweep-tensorrt'), { status: 409, body: { error: 'bench:hands is not ready. Update it under Prerequisites.' } });
  assert.equal(reads, 3, 'the start reads it again');
  assert.deepEqual(await bench('tune-sweep-tensorrt'), ['bench-hands', 'missing', 'No sweep command', 'update']);
  assert.deepEqual(await bench('tune'), ['bench-hands', 'ready'], 'the fresh frames test needs no sweep');
  lines = USAGE.slice(0, 6);
  assert.deepEqual(await bench('tune-sweep-tensorrt', 'all', true), ['bench-hands', 'missing', 'No bounded sweep variants', 'update']);
});

test('a skeleton layer test lists Smoothing', async t => {
  let available = false;
  const { rows } = await debugTests(t, { workspace: await builtWorkspace(t), smoothing: async () => available });
  assert.deepEqual(await rows('shake-smoothing'), [['smoothing', 'missing', 'Not available', 'update']]);
  assert.deepEqual(await rows('shake'), [], 'the Sync test runs no skeleton layer');
  assert.deepEqual(await rows('shake', 'no-layer'), [], 'a step without a skeleton layer');
  available = true;
  assert.deepEqual(await rows('shake-smoothing'), [['smoothing', 'ready']]);
});

test('Voice Assistant on Quest 2 lists the voice model files and names where a missing one is downloaded', async t => {
  let missing = 3;
  const { rows } = await debugTests(t, { workspace: await builtWorkspace(t), voiceModelsMissing: async () => missing });
  const models = async (check = 'voice-quest') => (await rows(check, 'all', false, 'headset')).filter(row => row[0] === 'voice-models');
  assert.deepEqual(await models(), [['voice-models', 'blocked', '3 missing. Download them in App > Models']]);
  missing = 0;
  assert.deepEqual(await models(), [['voice-models', 'ready']]);
  assert.deepEqual(await models('voice-microphone'), [], 'the microphone test needs no model files');
});
