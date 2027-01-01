import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { temporaryDirectory, onTeardown } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { withBrowser } from './browser-fixture.ts';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';

// Source: a reported run of Debug Tests > App launch on Browser where every launch was refused with "node.exe asked for the
// Browser preview, but it is not a browser". XR Build runs behind its front process, a Node.js process between the browser
// and the panel, which earlier tests left out. Here XR Build is started as a person starts it, front included, and a real
// Chrome presses Play on the Apps page and starts the Debug test. Run with XRB_TEST_BROWSER set to Chrome on a PC with a desktop.
const CHROME = process.env.XRB_TEST_BROWSER ?? '';
const options = { skip: !CHROME, timeout: 240_000 };
const powershell = (script: string) => new Promise<string>(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, encoding: 'utf8' }, (_e, out) => resolve(String(out))));
/** Programs holding a preview profile the panel made in this temporary folder. */
const previews = (root: string) => powershell(`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('xr-build-preview-') -and $_.CommandLine.Contains('${root.replaceAll("'", "''")}') } | ForEach-Object { $_.Name }`).then(out => out.split(/\r?\n/).filter(Boolean));

test('Play on the Apps page and App launch on Browser open the app in the browser that pressed them, behind the front', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'front-real' });
  const tmp = path.join(root, 'tmp'); await fs.mkdir(tmp);
  // The preview profiles of this test land in its own folder, so no other browser is counted.
  for (const name of ['TEMP', 'TMP']) { const was = process.env[name]; process.env[name] = tmp; onTeardown(t, () => { if (was === undefined) delete process.env[name]; else process.env[name] = was; }); }
  const source = path.join(root, 'workspace', 'projects', 'Apps', 'preview-source');
  await fs.mkdir(path.join(source, 'dist'), { recursive: true });
  await fs.writeFile(path.join(source, 'xrb-project.json'), JSON.stringify({ name: 'Preview source', kind: 'app', target: 'host', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(source, 'dist', 'index.html'), '<!doctype html><title>Preview source</title>');
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: REPO, workspace: path.join(root, 'workspace'), projects: path.join(root, 'workspace'), diagnosticsDir: path.join(root, 'diagnostics') } as never);
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  assert.equal(os.tmpdir(), tmp);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(origin, 'document.readyState === "complete"');
    const call = (method: string, url: string, body?: object) => evaluate(`fetch(${JSON.stringify(url)}, { method: ${JSON.stringify(method)}, headers: { 'content-type': 'application/json' }, body: ${body ? JSON.stringify(JSON.stringify(body)) : 'undefined'} }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }))`) as Promise<{ status: number; body: any }>;
    const list = await call('GET', '/api/projects');
    const project = (list.body.projects ?? list.body).find((p: { name?: string; id: string }) => /preview/i.test(`${p.name} ${p.id}`));
    assert.ok(project, 'the sample app is listed');
    const id = String(project.id).split('/').map(encodeURIComponent).join('/');

    // Play on the Apps page.
    let view = await call('GET', `/api/projects/${id}/portable-run`);
    if (view.body.platform !== 'browser') {
      await call('PUT', `/api/projects/${id}/active-run-slot`, { platform: 'browser', revision: view.body.slotRevision });
      view = await call('GET', `/api/projects/${id}/portable-run`);
    }
    const play = await call('POST', `/api/projects/${id}/preview`, { receipt: view.body.receipt, mode: 'built', token: crypto.randomUUID() });
    assert.ok(play.status < 300, `Play was answered ${play.status}: ${JSON.stringify(play.body)}`);
    let opened: string[] = [];
    for (const until = Date.now() + 60_000; !opened.length && Date.now() < until; await delay(500)) opened = await previews(tmp);
    assert.ok(opened.some(name => /chrome\.exe/i.test(name)), `Play opened the app in Chrome: ${opened}`);
    await call('POST', '/api/run/stop', {});

    // App launch on Browser.
    const started = await call('POST', '/api/debug/tests/start', { check: 'launch', part: 'open', platform: 'browser', app: String(project.id).split('/').pop() });
    assert.ok(started.status < 300, `the test was answered ${started.status}: ${JSON.stringify(started.body)}`);
    const { id: runId } = started.body as CheckRun;
    let run: CheckRun | undefined;
    for (const until = Date.now() + 150_000; !run && Date.now() < until; await delay(300)) {
      const state = (await call('GET', '/api/debug/tests')).body as { active: CheckRun | null; history: CheckRun[] };
      // The test asks whether the new browser view is visible; the opened Chrome is there, so the answer is Visible.
      if (state.active?.prompt) await call('POST', '/api/debug/tests/answer', { run: runId, prompt: state.active.prompt.id, answer: 'Visible' });
      run = state.active ? undefined : state.history.find(item => item.id === runId);
    }
    assert.ok(run, 'the test ended');
    assert.doesNotMatch(String(run.instruction), /not a browser/);
    assert.notEqual(run.outcome, 'failed', String(run.instruction));
  });
});
