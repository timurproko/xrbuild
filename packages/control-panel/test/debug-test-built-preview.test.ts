import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { prepareDebugTest } from './helpers/debug-test-preparation.ts';

// A built Browser part needs to display its app while Debug Tests still owns capture.
test('the built document opened by Debug Tests serves the selected app while its check owns capture', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'diagnostic-preview' });
  const source = path.join(workspace, 'projects', 'Apps', 'preview-source');
  await fs.mkdir(path.join(source, 'dist'), { recursive: true });
  await fs.writeFile(path.join(source, 'xrb-project.json'), JSON.stringify({ name: 'Preview source', kind: 'app', target: 'host', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  const title = '<title>Diagnostic preview source</title>';
  await fs.writeFile(path.join(source, 'dist', 'index.html'), `<!doctype html>${title}`);
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  const post = (route: string, body: object) => fetch(app.url + 'api/debug/tests/' + route, { method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const deadline = AbortSignal.timeout(20000);
  let receive!: (result: { response: Response; ordinary: number }) => void;
  const document = new Promise<{ response: Response; ordinary: number }>((resolve, reject) => {
    receive = resolve;
    deadline.addEventListener('abort', () => reject(new Error('The launch did not request its document')), {once:true});
  });
  app.panel.launchBrowser = async address => {
    const response = await fetch(address, { signal: deadline });
    const ordinary = await fetch(new URL(new URL(address).pathname, app.url), { signal: deadline });
    receive({ response, ordinary: ordinary.status });
    throw new Error('Document request complete');
  };
  // Recycle only the generated copy inside this fixture, not through the system Recycle Bin.
  app.panel.deleteProject = async project => {
    assert.match(project.id, /^pc-test-[a-f0-9-]{36}$/);
    assert.equal(path.resolve(project.dir), path.join(path.dirname(source), project.id));
    await fs.rm(project.dir, { recursive: true });
  };
  await prepareDebugTest(app.url, {check:'launch', part:'open', platform:'browser', app:'preview-source'});
  const run = await post('start', {check:'launch', part:'open', platform:'browser', app:'preview-source'});
  assert.equal(run.status, 202);
  const {id} = await run.json() as {id:string};
  try {
    const { response, ordinary } = await document, html = await response.text();
    assert.equal(response.status, 200, html);
    assert.ok(html.includes(title), 'The opened document must contain the selected app');
    assert.equal(ordinary, 409, 'Independent previews do not own the active check’s build');
  } finally {
    await post('stop', { run:id });
    for (;;) {
      const state = await (await fetch(app.url + 'api/debug/tests', { signal: AbortSignal.timeout(10000) })).json() as {active:{id:string}|null};
      if (!state.active) break;
      await delay(25, undefined, {signal:deadline});
    }
  }
});
