import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { SCRIPT_FOLDER } from './engine.mjs';
import { optionsFor, runCheck } from './fixtures/check-options.mjs';
import { buildTestPackage } from './preparation.mjs';

const checkout = path.resolve(SCRIPT_FOLDER, '../..');
const uiKit = { id: 'bundled:ui-kit', manifest: { name: 'UI Kit' } };
const cableNotice = 'Plug in the Quest with a USB cable and turn on Developer Mode';
const setupNotice = /The workspace's Android tools record is missing\./;

function setPanelPort(t, port) {
  const previous = process.env.XRB_PANEL_PORT;
  if (port) process.env.XRB_PANEL_PORT = port;
  else delete process.env.XRB_PANEL_PORT;
  t.after(() => {
    if (previous === undefined) delete process.env.XRB_PANEL_PORT;
    else process.env.XRB_PANEL_PORT = previous;
  });
}

function stubPanels(t, panels, respond) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { method, body }) => {
    const { port, pathname } = new URL(url);
    const panel = panels[port];
    const route = `${method} ${pathname}`;
    requests.push({ port, route, method });
    if (!panel) throw new TypeError('fetch failed');
    if (route === 'GET /api/ping') return Response.json({ app: 'ds-control-panel', repo: checkout, ...panel });
    if (route === 'GET /api/projects') return Response.json({ projects: [uiKit] });
    if (respond) return respond(route, body);
    throw new Error(`Unexpected panel request: ${route}`);
  });
  return requests;
}

test('embedded headset package stop: select the open checkout panel even when the installed panel also lists UI Kit', async t => {
  setPanelPort(t);
  const root = await temporaryDirectory(t, { prefix: 'headset-panel' });
  const dev = path.join(root, 'checkout', '.xrbuild');
  const requests = stubPanels(t, { 5180: { workspace: path.join(root, 'profile', '.xrbuild') }, 5181: { workspace: dev } });
  const options = optionsFor(['headset-package', '--out', root]);
  await assert.rejects(runCheck(options), error => error.logged === true);
  const log = await fs.readFile(options.logFile, 'utf8');
  assert.ok(log.includes(`Found the panel on port 5181; its workspace is ${dev}.`));
  assert.ok(requests.every(request => request.port !== '5180'), 'do not ask the installed panel for projects or build there');
});

test('embedded headset package stop: an installed panel is not a fallback when no development panel answers', async t => {
  setPanelPort(t);
  const root = await temporaryDirectory(t, { prefix: 'headset-no-panel' });
  const requests = stubPanels(t, {
    5180: { workspace: path.join(root, 'profile', '.xrbuild') },
    5192: { repo: path.join(root, 'another-checkout'), workspace: path.join(root, 'another-workspace') },
  });
  const options = optionsFor(['headset-package', '--out', root]);
  await assert.rejects(runCheck(options), /No development panel.*Open XR Build Dev, then rerun the test/);
  assert.ok(requests.every(request => request.route === 'GET /api/ping' && request.port !== '5180'));
});

test('embedded headset package stop: log the missing Android tools record, with no copy or install steps', async t => {
  setPanelPort(t, '6021');
  const root = await temporaryDirectory(t, { prefix: 'headset-no-setup' });
  const requests = stubPanels(t, { 6021: { workspace: root } });
  // Prerequisites built the package before Play; the check itself copies, builds and installs nothing.
  const options = { ...optionsFor(['headset-package', '--out', root]), prepared: { package: { apk: 'embedded-check.apk', sha256: '0', version: '1.0.0' } } };
  await assert.rejects(runCheck(options), setupNotice);
  assert.match(await fs.readFile(options.logFile, 'utf8'), setupNotice);
  assert.ok(requests.every(request => request.port === '6021' && request.method === 'GET'));
});

test('UI Kit export follow-up: building the test package keeps the original README in its temporary UI Kit copy', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-copy' });
  const source = new URL('../../embedded/projects/core/ui-kit/README.md', import.meta.url);
  const original = await fs.readFile(source);
  const config = path.join(root, 'config', 'plugins', 'platform-headset');
  const sdk = path.join(config, 'tools', 'android-sdk');
  const platformTools = path.join(sdk, 'platform-tools');
  await fs.mkdir(platformTools, { recursive: true });
  await fs.writeFile(path.join(platformTools, process.platform === 'win32' ? 'adb.exe' : 'adb'), '');
  await fs.writeFile(path.join(config, 'installed.json'), JSON.stringify({ androidSdk: { path: sdk } }));
  let duplicate, readmeBeforeRemoval;

  stubPanels(t, { 6022: { workspace: root, projects: root } }, async (route, body) => {
    switch (route) {
      case 'GET /api/headset/device':
        return Response.json({ tools: true, quest: null, reason: cableNotice, problem: false });
      case 'POST /api/projects/bundled%3Aui-kit/duplicate': {
        const { folder } = JSON.parse(body);
        duplicate = { id: folder, dir: `projects/core/${folder}` };
        await fs.mkdir(path.join(root, duplicate.dir), { recursive: true });
        await fs.copyFile(source, path.join(root, duplicate.dir, 'README.md'));
        await fs.writeFile(path.join(root, duplicate.dir, 'index.html'), '<!doctype html><title>UI Kit</title>');
        return Response.json(duplicate, { status: 201 });
      }
      case `GET /api/projects/${duplicate?.id}/portable-run`:
        return Response.json({ platform: 'headset', workingRevision: 'w0', values: {} });
      case `PUT /api/projects/${duplicate?.id}/portable-run`:
        return Response.json({});
      case `POST /api/projects/${duplicate?.id}/delete`: {
        const copy = path.join(root, duplicate.dir);
        readmeBeforeRemoval = await fs.readFile(path.join(copy, 'README.md'));
        await fs.rm(copy, { recursive: true });
        return Response.json({});
      }
      default:
        throw new Error(`Unexpected panel request: ${route}`);
    }
  });

  // The build stops at the first request this stand-in does not answer, and still removes its copy.
  await assert.rejects(buildTestPackage({ port: 6022, workspace: root, projectsRoot: root }));
  assert.ok(readmeBeforeRemoval?.equals(original), 'the check must leave the copied README byte-for-byte intact');
  assert.deepEqual(await fs.readFile(source), original);
});
