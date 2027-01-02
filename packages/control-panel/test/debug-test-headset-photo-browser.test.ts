import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import type { TestState } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep, EVENTS_OPEN } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { prepareDebugTest } from './helpers/debug-test-preparation.ts';

const APP = 'bundled:ui-kit';
const UI_KIT = path.join(REPO, 'embedded/projects/core/ui-kit');
const questions = [
  { check: 'inputs', part: 'hands', choice: 'Yes' },
  { check: 'handlook', part: 'vr', choice: 'Yes' },
] as const;

// The engine still presents the real questions. Prerequisites prepares the real test copy; stand in only for the headset's
// launch, frame lease and photo, so this test never opens a browser on a headset or uses an installed development workspace.
async function headsetPanel(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'debug-headset-photo' }), workspace = path.join(root, 'workspace');
  await fs.mkdir(workspace);
  const port = await freePort(), previous = process.env.USERPROFILE;
  process.env.USERPROFILE = path.join(root, 'profile');
  let server: ReturnType<typeof createServer>;
  try { server = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(root, 'diagnostics'), port }); }
  finally { if (previous === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = previous; }
  onTeardown(t, () => server.close());
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  const device = { tools: true, quest: { serial: 'fixture', name: 'Meta Quest 3', transport: 'usb' as const }, reason: null, problem: false };
  t.mock.method(server.panel, 'headsetStatus', async () => device);
  const runner = server.panel.runner, idle = runner.state();
  let run = idle, copy = '', appName = '', values = { general: { mode: 'vr', inputs: ['hand'] } }, revision = 0;
  t.mock.method(runner, 'state', () => run);
  const png = await fs.readFile(path.join(UI_KIT, 'icon.png'));
  // Use real PNG bytes at the headset frame boundary; only the transport that would draw two eyes is absent.
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  server.panel['headsetShot'] = { serial: device.quest.serial, link: new HeadsetLink({ run: null, wifi: { read: async () => null, write: async () => assert.fail('Wi-Fi is outside this check') } }) };
  t.mock.method(server.panel.headsetEyes, 'request', async () => ({ bytes: png, mode: 'vr', separationMm: 63, width, height }));
  const request = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input)), method = init?.method ?? 'GET';
    if (url.origin !== new URL(server.url).origin) return request(input, init);
    const route = decodeURIComponent(url.pathname), body = init?.body ? JSON.parse(String(init.body)) : null;
    if (route === `/api/projects/${APP}/duplicate` && method === 'POST') {
      const response = await request(input, init);
      copy = (await response.clone().json()).id; appName = body.name;
      return response;
    }
    if (!new Headers(init?.headers).has('x-xrb-check-session')) return request(input, init);
    if (route === `/api/projects/${APP}/portable-run/platform/headset`) return Response.json({ values });
    if (route === `/api/projects/${copy}/portable-run`) {
      if (method === 'PUT') { values = body.values; revision++; return Response.json({}); }
      return Response.json({ values, platform: 'headset', workingRevision: String(revision), receipt: { platform: 'headset', revision: String(revision) } });
    }
    if (route === '/api/headset/device') return Response.json(device);
    if (route === '/api/hands/presets') return Response.json({ presets: [{ id: 'default', name: 'Default' }] });
    if (route === `/api/projects/${copy}/headset-run` && method === 'POST') {
      run = { ...idle, projectId: copy, projectName: appName, platform: 'headset', phase: 'running', mode: 'dev', startedMs: Date.now(),
        headset: { stage: 'immersive', pageLoaded: true, frameReady: true, frameDocument: copy, automatic: true } };
      return Response.json({ url: new URL(server.url).origin });
    }
    if (route === `/api/projects/${copy}/runtime-settings` && run.headset) {
      if (method === 'PUT') {
        run = { ...run, headset: { ...run.headset, mode: body.headset.mode } };
        return Response.json({});
      }
      return Response.json({ headset: { modeGeneration: 'session-output', confirmedMode: { document: copy, requestId: run.headset.mode?.requestId } } });
    }
    if (route === '/api/run/stop-owned' && body?.projectId === run.projectId && body?.startedMs === run.startedMs) {
      run = idle; return Response.json(run);
    }
    if (route === `/api/projects/${copy}/delete` && method === 'POST') {
      await fs.rm(path.join(workspace, 'projects', 'unsorted', copy), { recursive: true });
      return Response.json({ deleted: copy });
    }
    return request(input, init);
  });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const api = async (action = '', body?: object) => {
    const response = await request(`${server.url}api/debug/tests${action}`, body ? {
      method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
    } : {});
    assert.ok(response.ok, `${action}: ${response.status} ${await response.clone().text()}`);
    return response.json();
  };
  return { server, api, eyeSize: [width / 2, height], lapseFrame: () => { if (run.headset) run = { ...run, headset: { ...run.headset, frameReady: false } }; } };
}

// Intent: take a screenshot during Hands only, see and copy it immediately, and use the camera from the first
// Hand appearance question. The earlier stale Debug Tests report calls for checking slow reads during repeated run events.
test('headset test questions can take and copy photos before old Recordings reads finish', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const { server, api, eyeSize, lapseFrame } = await headsetPanel(t);
  const camera = 'document.querySelector(\'#test-run-controls button[aria-label="Take photo"]\')';
  const answers = 'document.querySelectorAll(\'dialog[aria-labelledby="test-run-title"][open] button\')';
  const recordings = 'document.querySelector(\'[data-console-item="plugin-bundled-hand-recorder-recordings"]\')';
  const tiles = 'document.querySelectorAll(\'#activity-plugin-bundled-hand-recorder-recordings .ds-media-card\')';
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, detail: string, ms = 12000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await evaluate(expression)) return;
      assert.fail(detail);
    };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const picture = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(picture.data, 'base64'));
    };
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: new URL(server.url).origin });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    // Let the real endpoints finish reading, then hold their replies in the browser. The first list sees the idle state
    // and no new photo. Releasing it alone after the capture cannot be hidden by a fresh poll immediately correcting it.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.theme', 'dark');
      const realFetch = window.fetch.bind(window);
      window.photoTest = { lists: 0, hands: 0, events: 0, release: null };
      window.addEventListener('debug-test-changed', () => window.photoTest.events++);
      window.fetch = async (...args) => {
        const response = await realFetch(...args), route = new URL(args[0], location.href).pathname;
        if (route === '/api/screenshots/list') {
          await response.clone().text();
          await new Promise(done => { if (++window.photoTest.lists === 1) window.photoTest.release = done; });
        } else if (route.endsWith('hand-recorder/state')) {
          await response.clone().text();
          await new Promise(() => { window.photoTest.hands++; });
        }
        return response;
      };` });
    for (const { check, part, choice } of questions) {
      await prepareDebugTest(server.url, { check, part, platform: 'headset', app: APP });
      await navigate(`${server.url}debug/?photo=${check}#test`, `${camera} && ${recordings} && ${EVENTS_OPEN}`);
      await until('photoTest.lists === 1 && photoTest.hands === 1', 'both library responses are held before launch');
      assert.equal(await evaluate(`${camera}.disabled`), true, 'the camera waits for a running app');
      const { id } = await api('/start', { check, part, platform: 'headset', app: APP });
      const events = setInterval(() => server.hub.send('run', server.panel.runner.state()), 500);
      try {
        const asking = `[...${answers}].some(button => button.textContent === ${JSON.stringify(choice)})`;
        await until(asking, `the actual ${check} test reaches its first question`, check === 'handlook' ? 25000 : undefined);
        const promptBefore = ((await api()) as TestState).active?.prompt;
        assert.ok(promptBefore?.choices.includes(choice));
        const count = await evaluate('photoTest.events');
        if (check === 'handlook') lapseFrame();
        await until(`photoTest.events >= ${count + 2}`, 'the headset run keeps sending events over the held reads');
        await shot(`${check}-question`);
        await until(`!!${camera} && !${camera}.disabled`, `${check}: the camera enables while both library reads are held`);
        await shot(`${check}-enabled`);
        await evaluate(`${recordings}.click(); ${camera}.click()`);
        await until(`${tiles}.length === 1`, `${check}: the new photo appears without waiting for either library`);
        assert.match(await evaluate(`${tiles}[0].getAttribute('aria-label')`), /UI Kit .*Headset, Photo/);
        const photo = await evaluate(`${tiles}[0].querySelector('img').src`);
        await until(`!${camera}.disabled`, 'the camera is ready for another photo after saving');
        await evaluate('photoTest.release(); new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');
        assert.deepEqual(await evaluate(`[...${tiles}].map(tile => tile.querySelector('img').src)`), [photo], 'a stale list cannot replace the just-saved photo');
        assert.equal(await evaluate(`${camera}.disabled`), false, 'a stale idle list cannot disable the camera');
        await shot(`${check}-recordings`);
        await evaluate(`${tiles}[0].click()`);
        await until(`!!document.querySelector('dialog.shot-viewer[open] [aria-label="Copy image"]')`, 'the new photo opens');
        const { x, y } = await evaluate(`(() => { const r = document.querySelector('dialog.shot-viewer [aria-label="Copy image"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        await until(`document.querySelector('dialog.shot-viewer .ds-copy-pill.is-shown')?.textContent === 'Copied'`, 'the viewer confirms Copy image');
        assert.deepEqual(await evaluate(`(async () => { const [item] = await navigator.clipboard.read(); const image = await createImageBitmap(await item.getType('image/png')); return [image.width, image.height]; })()`), eyeSize);
        assert.equal(await evaluate(asking), true, 'the question is still visible after copying');
        assert.equal(((await api()) as TestState).active?.prompt?.id, promptBefore.id, 'capturing and copying do not answer the question');
        await shot(`${check}-copied`);
      } finally {
        clearInterval(events);
        if (((await api()) as TestState).active?.id === id) await api('/stop', { run: id });
        for (const end = Date.now() + 20000; ((await api()) as TestState).active; await sleep(50)) assert.ok(Date.now() < end, 'the stopped test releases the panel');
      }
    }
  });
});
