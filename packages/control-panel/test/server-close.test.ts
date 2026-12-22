import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import http, { type ServerResponse } from 'node:http';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { HttpError } from '../src/http.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// Panel shutdown contract: close() resolves only after request handlers already running have finished. A Run settings
// save whose page had disconnected kept running after close() and wrote into a test workspace that teardown was removing.

const fullscreen = { general: { fullscreen: true } };

/** Sends a real Fullscreen save, holds it once its body is read, then disconnects the page, as a Chrome test that ends does. */
async function disconnectedSave(t: TestContext) {
  const f = await componentSettingsFixture(t), route = '/api/projects/launcher/portable-run';
  const view = (await f.request('GET', route)).json;
  const events: string[] = [], entered = Promise.withResolvers<void>(), hold = Promise.withResolvers<boolean>();
  const runSettings = f.server.panel.runSettings, save = runSettings.projectRoute.bind(runSettings);
  runSettings.projectRoute = async (method, p, rest, body) => {
    if (method !== 'PUT') return save(method, p, rest, body);
    const edit = await body();
    entered.resolve();
    // A held save that is given up ends as a refusal, which the panel does not log as a failure.
    if (!await hold.promise) throw new HttpError(409, 'The held save was given up');
    const saved = await save(method, p, rest, async () => edit);
    events.push('save finished');
    return saved;
  };
  const response = new Promise<ServerResponse>(resolve => f.server.server.prependOnceListener('request', (_req, res) => resolve(res)));
  const page = http.request(new URL(route, f.server.url), { method: 'PUT', agent: false, headers: { origin: new URL(f.server.url).origin, 'content-type': 'application/json' } });
  page.on('error', () => {});
  page.end(JSON.stringify({ action: 'write', platform: 'desktop', revision: view.workingRevision, values: fullscreen }));
  const res = await response;
  await entered.promise;
  page.destroy();
  await once(res, 'close');
  const tools = f.server.managedTools, closeTools = tools.close.bind(tools);
  tools.close = async () => { events.push('services closing'); return closeTools(); };
  const savedFiles = async () => (await fs.readdir(path.join(f.workspace, 'config'), { recursive: true }).catch(() => []))
    .filter(name => path.basename(name) === 'portable-run-working.json').map(name => path.join(f.workspace, 'config', name));
  return { f, events, release: hold.resolve, savedFiles };
}

test('close() waits for a save whose page disconnected, before the services it uses close', async t => {
  const { f, events, release, savedFiles } = await disconnectedSave(t);
  const closing = f.server.close().then(() => { events.push('closed'); });
  // close() runs every step that does not wait for requests within this turn, so without the wait services are closing already.
  await new Promise(resolve => setImmediate(resolve));
  release(true);
  await closing;
  assert.deepEqual(events, ['save finished', 'services closing', 'closed']);
  const [file, ...others] = await savedFiles();
  assert.equal(others.length, 0);
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).entries.desktop.values, fullscreen);
});

test('close() stops waiting for a request still running at the shutdown limit', async t => {
  const { f, events, release, savedFiles } = await disconnectedSave(t);
  f.server.panel.serviceCloseMs = 500;
  await f.server.close();
  assert.deepEqual(events, ['services closing']);
  release(false);
  assert.deepEqual(await savedFiles(), []);
});
