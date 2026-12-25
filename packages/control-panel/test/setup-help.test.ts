import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { setupHelpLink } from '../ui/shared/models/setup-help.js';
import { userPrerequisite } from '../src/user-prerequisite.ts';
import { meshSetupPlan } from '../src/hand-mesh-setup.ts';
import { Panel } from '../src/panel.ts';
import { openSetupHelp } from '../src/setup-help.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';
import { panelSetupAdapter } from '../ui/features/hands/hands-mesh-setup.js';
import { packagedSetupAdapter } from '../ui/features/console/packaged-setup.js';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const helpLink = { text: 'Download here', url: 'https://example.org/models?version=1#archive' };
const invalid = [null, [], [helpLink], {}, { ...helpLink, extra: true }, { ...helpLink, text: '' }, { ...helpLink, text: 'x'.repeat(41) },
  { ...helpLink, text: '<b>Help</b>' }, { ...helpLink, text: 'Help\nlink' },
  ...['javascript:alert(1)', 'file:///archive.zip', 'data:text/html,test', 'http://example.org', '//example.org', '/models', 'https:',
    'https:/example.org', 'https:///example.org', 'https://', 'https://[bad', 'https://example.org:bad', 'https://user:pass@example.org',
    'https://@example.org', 'https://example.org/ bad', 'https://example.org/\npath', 'https://example.org/\\path',
    'https://example.org/%xx', 'https://example.org/%0a', 'https://example.org/%7f', 'https://example.org/' + 'a'.repeat(2048)]
    .map(url => ({ ...helpLink, url }))];

test('optional help uses a strict bounded HTTPS declaration in both packaged parsing paths', () => {
  assert.equal(setupHelpLink(undefined), undefined);
  assert.equal(userPrerequisite(surfacePrerequisite()).helpLink, undefined);
  assert.deepEqual(setupHelpLink(helpLink), helpLink);
  assert.deepEqual(userPrerequisite({ ...surfacePrerequisite(), helpLink }).helpLink, helpLink);
  assert.deepEqual(setupHelpLink({ text: 'Help', url: 'HTTPS://example.org/a%20b' }), { text: 'Help', url: 'HTTPS://example.org/a%20b' });
  for (const value of invalid) {
    assert.throws(() => setupHelpLink(value), /help link/, JSON.stringify(value));
    assert.throws(() => userPrerequisite({ ...surfacePrerequisite(), helpLink: value }), /help link/, JSON.stringify(value));
    assert.throws(() => packagedSetupAdapter({ ...surfacePrerequisite(), helpLink: value }, {}), /help link/, JSON.stringify(value));
  }
});

test('both adapters expose a no-target help operation and preserve declared metadata', async t => {
  const requests: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (route: string, options: any) => {
    requests.push([route, JSON.parse(options.body)]);
    return Response.json(route.endsWith('setup-plan') ? { input: { label: 'Model file', accept: '.zip', helpLink }, items: [] } : { opened: true });
  });
  const panel = panelSetupAdapter({ owner: 'workspace:surface', label: 'Surface' });
  assert.deepEqual((await panel.plan()).input.helpLink, helpLink);
  await panel.openHelp();
  assert.deepEqual(requests[1], ['/api/hands/postprocessing/setup-help', { owner: 'workspace:surface' }]);
  const calls: unknown[] = [];
  const packaged = packagedSetupAdapter({ ...surfacePrerequisite(), helpLink }, { openHelp: async (...args: unknown[]) => { calls.push(args); } });
  assert.deepEqual((await packaged.plan()).input.helpLink, helpLink);
  await packaged.openHelp(); assert.deepEqual(calls, [[]], 'no renderer-supplied URL operand');
  await assert.rejects(packagedSetupAdapter(surfacePrerequisite(), { openHelp: () => { throw Error('must not call'); } }).openHelp());
});

test('author setup parser refuses invalid help and panel route opens only its resolved declaration', async t => {
  const root = await temporaryDirectory(t, { prefix: 'setup-help' });
  const plugin = path.join(root, 'plugins/surface'); await fs.mkdir(plugin, { recursive: true });
  const core = path.resolve(import.meta.dirname, '../../..');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Surface', type: 'plugin', version: '1.0.0',
    exports: { 'mesh-runtime-setup': './setup.mjs' }, handMesh: { version: 2, id: 'surface', label: 'Surface', program: 'engine.exe', args: [], runtime: { id: 'surface', generation: 'g1' }, capabilities: ['final-pose-observations-v1'], settingsVersion: 1, settings: [] } }));
  let revision = 0;
  const declare = async (value: unknown) => {
    const source = `export function plan(){return ${JSON.stringify({ consent: 'one', destination: 'home', items: [], licences: [], downloadBytes: 0, installedBytes: 0, input: { label: 'Model file', accept: '.zip', ...(value === undefined ? {} : { helpLink: value }) } })}};export async function install(){};// ${revision++}`;
    await fs.writeFile(path.join(plugin, 'setup.mjs'), source);
  };
  await declare(helpLink);
  assert.deepEqual((await meshSetupPlan(core, root, 'workspace:surface')).input?.helpLink, helpLink);
  const opened: string[] = [], context = { repo: core, workspace: root, openSetupHelp: async (url: string) => { opened.push(url); } };
  const server = http.createServer((req, res) => {
    Panel.prototype.route.call(context as any, 'POST', ['hands', 'postprocessing', 'setup-help'], req, res).catch(error => {
      res.writeHead(error.status ?? 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: error.message }));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  onTeardown(t, () => new Promise<void>(resolve => server.close(() => resolve())));
  const url = `http://127.0.0.1:${(server.address() as any).port}/`;
  const post = (body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post({ owner: 'workspace:surface' })).status, 200);
  assert.deepEqual(opened, [helpLink.url]);
  assert.equal((await post({ owner: 'workspace:surface', url: 'https://example.org/forged' })).status, 400);
  assert.equal((await post({ owner: 'workspace:missing' })).status, 404);
  assert.equal((await post(null)).status, 400);
  await declare(undefined);
  assert.equal((await meshSetupPlan(core, root, 'workspace:surface')).input?.helpLink, undefined);
  assert.equal((await post({ owner: 'workspace:surface' })).status, 404);
  for (const value of invalid) { await declare(value); await assert.rejects(meshSetupPlan(core, root, 'workspace:surface'), /help link/); }
  assert.deepEqual(opened, [helpLink.url], 'missing and forged requests opened nothing');
});

test('system browser opener uses a separate validated URL argument and no command shell', async () => {
  const calls: unknown[] = [], child = new EventEmitter() as any; child.unref = () => calls.push('unref');
  await openSetupHelp(helpLink.url, ((...args: unknown[]) => { calls.push(args); queueMicrotask(() => child.emit('spawn')); return child; }) as any);
  assert.deepEqual(calls, [['rundll32.exe', ['url.dll,FileProtocolHandler', helpLink.url], { detached: true, stdio: 'ignore', windowsHide: true }], 'unref']);
  await assert.rejects(openSetupHelp('javascript:alert(1)', (() => { throw Error('must not launch'); }) as any), /help link/);
});
