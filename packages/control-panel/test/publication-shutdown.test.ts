import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { Job } from '../src/jobs.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const actions = ['restart', 'quit'] as const;
const project = '/api/projects/sample';
const shutdownPath = (action: typeof actions[number]) => `/api/${action}`;
const waiting = /Wait for publication to finish/;

async function isolatedPanel(t: TestContext, withPublisher = false) {
  const workspace = await temporaryDirectory(t, { prefix: 'publish-shutdown' });
  const repo = withPublisher ? REPO : path.join(workspace, 'core');
  const panel = createServer({ repo, workspace, port: await freePort(), developerMode: withPublisher });
  const origin = new URL(panel.url).origin;
  const headers = { origin, 'content-type': 'application/json' };
  const post = (route: string, body = {}) => fetch(new URL(route, origin), {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  onTeardown(t, () => panel.close());
  if (withPublisher) {
    const source = path.join(workspace, 'projects', 'Apps', 'sample');
    const config = path.join(workspace, 'config', 'plugins', 'publisher-webxr');
    await fs.mkdir(path.join(source, 'dist'), { recursive: true });
    await fs.mkdir(config, { recursive: true });
    await fs.writeFile(path.join(source, 'xrb-project.json'), JSON.stringify({
      name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
      publication: { enabled: true, publisher: 'local-test', id: '9623862c-52d6-4cfb-800e-adce3f750fcb', slug: 'sample' },
    }));
    await fs.writeFile(path.join(source, 'dist', 'index.html'), '<!doctype html><title>Sample</title><p id="app">Sample app</p>');
    await fs.writeFile(path.join(config, 'config.json'), JSON.stringify({ localPort: await freePort() }));
    await panel.panel.loadPublishers();
  }
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  const local = panel.panel.publishers.found.find(item => item.publisher.name === 'local-test')?.publisher;
  if (local && 'close' in local && typeof local.close === 'function') onTeardown(t, local.close.bind(local));
  return { ...panel, origin, headers, post, local };
}

function assertPublicationBlocked(status: number, body: string) {
  assert.equal(status, 409, body);
  const refusal = JSON.parse(body);
  assert.match(refusal.error, waiting);
  assert.equal(refusal.details.retryWhenIdle, true);
  assert.equal(refusal.details.needsConfirm, undefined, 'confirmation is not offered for a publication');
}

// Publication shutdown contract: a queued publication can start while other work drains, so confirmation cannot skip it.
test('Restart and Quit refuse even a queued publication', { timeout: 20_000 }, async t => {
  const panel = await isolatedPanel(t);
  const endBuild = Promise.withResolvers<void>();
  const build = panel.panel.jobs.start('web-build', 'sample', 'Build Sample', () => endBuild.promise);
  const publication = panel.panel.jobs.start('publication', 'sample', 'Publish Sample', async () => {}, 'publish');
  try {
    assert.equal(publication.state, 'queued');
    for (const action of actions) {
      const response = await panel.post(shutdownPath(action), { confirm: true });
      assertPublicationBlocked(response.status, await response.text());
    }
    assert.equal(publication.state, 'queued');
  } finally {
    endBuild.resolve();
    await Promise.all([panel.panel.jobs.wait(build), panel.panel.jobs.wait(publication)]);
  }
  assert.equal(publication.state, 'done');
});

for (const action of actions) {
  // Publication shutdown contract: check again after a confirmed request's body arrives, then allow retry after completion.
  test(`${action} checks for publications admitted while reading confirmation`, { timeout: 20_000 }, async t => {
    const panel = await isolatedPanel(t);
    const shutdown = Promise.withResolvers<void>();
    panel.panel.onQuit = panel.panel.onRestart = () => shutdown.resolve();
    const route = shutdownPath(action);
    const confirmed = '{"confirm":true}';
    const reading = once(panel.server, 'request', { signal: AbortSignal.timeout(10_000) });
    const request = http.request(`${panel.origin}${route}`, {
      method: 'POST', headers: { ...panel.headers, 'content-length': Buffer.byteLength(confirmed) }, signal: AbortSignal.timeout(10_000),
    });
    onTeardown(t, () => { request.destroy(); });
    const response = once(request, 'response').then(async ([reply]) => {
      const message: http.IncomingMessage = reply;
      const body = await Array.fromAsync(message);
      return { status: message.statusCode!, body: Buffer.concat(body).toString('utf8') };
    });
    void response.catch(() => {});
    request.flushHeaders();
    await reading;
    const running = Promise.withResolvers<void>(), endPublication = Promise.withResolvers<void>();
    const job = panel.panel.jobs.start('publication', 'sample', 'Publish Sample', () => {
      running.resolve();
      return endPublication.promise;
    }, 'publish');
    try {
      await running.promise;
      request.end(confirmed);
      const refusal = await response;
      assertPublicationBlocked(refusal.status, refusal.body);
      const ping = await fetch(`${panel.origin}/api/ping`);
      assert.equal(ping.status, 200);
      assert.equal((await ping.json()).instanceId, panel.panel.instanceId);
      assert.equal(job.state, 'running');
      assert.equal(job.cancellable, false);
    } finally {
      endPublication.resolve();
      await panel.panel.jobs.wait(job);
    }
    assert.equal(job.state, 'done');
    const accepted = await panel.post(route, { confirm: true });
    assert.equal(accepted.status, 200, await accepted.text());
    await shutdown.promise;
  });
}

// Publication shutdown contract: Quit must close admission even to an unpublish request already preparing the project.
test('Quit closes admission to a publication already preparing', { timeout: 20_000 }, async t => {
  const panel = await isolatedPanel(t, true);
  assert.ok(panel.local, 'the loopback publisher is available');
  const ready = Promise.withResolvers<void>(), finishPreparation = Promise.withResolvers<void>();
  const prepare = panel.panel.prepareProject.bind(panel.panel);
  panel.panel.prepareProject = async p => {
    const prepared = await prepare(p);
    ready.resolve();
    await finishPreparation.promise;
    return prepared;
  };
  // Hold the listener open like a slow shutdown so the admitted request can continue through the job gate.
  panel.panel.onQuit = () => {};
  const publish = panel.post(`${project}/unpublish`, { confirm: true });
  try {
    const earlyResponse = await Promise.race([ready.promise, publish]);
    if (earlyResponse) assert.fail(await earlyResponse.text());
    panel.server.once('request', (_request, response) => response.once('finish', () => finishPreparation.resolve()));
    const accepted = await panel.post('/api/quit', { confirm: true });
    assert.equal(accepted.status, 200, await accepted.text());
  } finally { finishPreparation.resolve(); }
  const refused = await publish;
  const body = await refused.text();
  if (refused.status === 202) await panel.panel.jobs.wait(panel.panel.jobs.get(JSON.parse(body).id)!);
  assert.equal(refused.status, 409, body);
  assert.equal(JSON.parse(body).error, 'The panel is quitting');
  assert.equal(panel.panel.jobs.list().some(job => job.kind === 'publication'), false);
});

// Publication shutdown contract: the real job stream disables Restart in Chrome until the loopback release is live.
test('the status bar explains why Restart is unavailable until publication finishes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const panel = await isolatedPanel(t, true);
  assert.ok(panel.local?.releases, 'the loopback publisher supports releases');
  // Model changed server code without touching the checkout. The status route refreshes even during publishing.
  const freshness = panel.panel.panelFreshness();
  t.mock.method(panel.panel, 'panelFreshness', () => ({ ...freshness, outdated: true, newestSource: 'packages/control-panel/src/panel.ts' }));
  const prepared = await panel.post(`${project}/build-web`);
  assert.equal(prepared.status, 202);
  const build: Job = await prepared.json();
  const built = await panel.panel.jobs.wait(panel.panel.jobs.get(build.id)!);
  assert.equal(built.state, 'done', built.error ?? 'static app build');
  const publish = panel.local.releases.publish.bind(panel.local.releases);
  const enteredPublisher = Promise.withResolvers<void>(), letPublish = Promise.withResolvers<void>();
  panel.local.releases.publish = async input => {
    enteredPublisher.resolve();
    await letPublish.promise;
    return publish(input);
  };
  const settings = await fetch(`${panel.origin}${project}/portable-run`);
  assert.equal(settings.status, 200);
  const started = await panel.post(`${project}/publish`, { version: '0.1.0', receipt: (await settings.json()).receipt });
  assert.equal(started.status, 202, started.ok ? undefined : await started.text());
  const job = panel.panel.jobs.get((await started.json()).id)!;
  try {
    await Promise.race([enteredPublisher.promise, panel.panel.jobs.wait(job).then(result => assert.fail(result.error ?? 'publication finished before reaching the hold'))]);
    await withBrowser(async ({ navigate, evaluate }) => {
      const restart = `document.querySelector('[data-status-item="restart"]')`;
      await navigate(`${panel.origin}/design`, `${restart}?.dataset.tooltip === 'Publication in progress' && document.xrbConsole?.jobs.get(${job.id})?.state === 'running'`);
      assert.deepEqual(await evaluate(`[${restart}.hidden, ${restart}.getAttribute('aria-disabled'), ${restart}.dataset.tooltip]`), [false, 'true', 'Publication in progress']);
      await evaluate(`document.querySelector('[data-status-menu="more"]').click();${restart}.click()`);
      assert.equal(await evaluate('!!document.xrbPanelRestarting'), false, 'the blocked click does not start reloading');
      letPublish.resolve();
      const result = await panel.panel.jobs.wait(job);
      assert.equal(result.state, 'done', result.error ?? 'publication');
      const site = await fetch(`${panel.local!.origin}/apps/sample/`);
      assert.equal(site.status, 200);
      assert.match(await site.text(), /<p id="app">Sample app<\/p>/);
      const restored = await evaluate(`new Promise(resolve => {
        const button = ${restart};
        const read = () => {
          if (button.hidden || button.getAttribute('aria-disabled') !== 'false') return;
          observer.disconnect();
          resolve(button.dataset.tooltip);
        };
        const observer = new MutationObserver(read);
        observer.observe(button, { attributes: true, attributeFilter: ['hidden', 'aria-disabled'] });
        read();
      })`);
      assert.equal(restored, 'Panel code changed');
    });
  } finally {
    letPublish.resolve();
    await panel.panel.jobs.wait(job);
  }
});
