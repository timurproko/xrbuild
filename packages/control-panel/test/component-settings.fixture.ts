import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import type { TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { monitorNames } from '../src/monitors.ts';

export async function copyPanelRuntimeModules(core: string) {
  for (const file of ['interaction/core/cursor-drawing.ts', 'controller-mapping.ts', 'controller-schemas.ts'].map(name => `packages/runtime/src/${name}`)) {
    await fs.mkdir(path.dirname(path.join(core, file)), { recursive: true });
    await fs.copyFile(path.join(REPO, file), path.join(core, file));
  }
}

export async function componentSettingsFixture(t: TestContext, options: { libraryName?: string; launcher?: object; bundled?: object; plain?: object; libraries?: Record<string, object> } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'component-settings' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const writeProject = async (owner: string, name: string, extra = {}) => {
    const dir = path.join(owner, 'projects/unsorted', name);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name, kind: 'app', entry: '.', ...extra }));
    await fs.writeFile(path.join(dir, 'index.html'), '<html><body>fixture</body></html>');
    return dir;
  };
  const kit = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/ui-kit/app.json'), 'utf8'));
  const launcher = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/launcher/app.json'), 'utf8'));
  await writeProject(path.join(core, 'embedded'), 'ui-kit', { name: options.libraryName ?? 'UI Kit', componentLibrary: kit.componentLibrary });
  // More libraries beside UI Kit, named by their folder: a folder `voice` is the library `bundled:voice`.
  for (const [folder, componentLibrary] of Object.entries(options.libraries ?? {})) await writeProject(path.join(core, 'embedded'), folder, { name: folder, componentLibrary });
  // Hand input: Settings shows Hands (the preset) only for apps that take it.
  const hands = { inputs: ['mouse', 'keyboard', 'hand'] };
  const local = await writeProject(workspace, 'launcher', { componentLibraries: launcher.componentLibraries, description: 'Keep me', ...hands, ...options.launcher });
  const plain = await writeProject(workspace, 'plain', { ...hands, ...options.plain });
  const source = await writeProject(path.join(core, 'embedded'), 'launcher', { componentLibraries: launcher.componentLibraries, ...hands, ...options.bundled });
  // The core serves the runtime's cursor drawing to the Mouse section's preview under /sdk/, as the real core does.
  // So are the controller mapping rules, which Application > Controllers reads.
  await copyPanelRuntimeModules(core);
  const port = await freePort(), server = createServer({ repo: core, workspace, port });
  server.panel.voiceTermsDirectory = path.join(root, 'user-data');
  // One virtual screen in place of the machine's own read: that read starts PowerShell, which on a busy CI runner was still
  // running after 9 s while Display showed Refreshing. A test that needs another screen list sets panel.monitors itself.
  server.panel.monitors = async () => monitorNames([{ index: 0, device: '\\\\.\\DISPLAY1', name: 'Generic PnP Monitor', primary: true, width: 1920, height: 1080,
    devicePath: '\\\\?\\DISPLAY#MSH062E#5&1a097cd8&0&UID5527112#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}' }]);
  // The Disconnected press reads Windows' USB list through PowerShell too; a test that places a miss sets panel.questUsb.
  server.panel.questUsb = async () => ({ entries: null });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const request = async (method: string, route: string, body?: unknown) => {
    const response = await fetch(new URL(route, server.url), { method, headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, json: await response.json() as any };
  };
  const get = async (id = 'launcher') => (await request('GET', `/api/projects/${encodeURIComponent(id)}`)).json;
  const save = (p: any, value: string) => request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, componentSettings: { 'bundled:ui-kit': { theme: value } } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  const refreshWithPlainName = async (name: string) => {
    const file = path.join(plain, 'xrb-project.json');
    const manifest = JSON.parse(await fs.readFile(file, 'utf8'));
    await fs.writeFile(file, JSON.stringify({ ...manifest, name }));
    server.hub.send('projects-changed', {});
  };
  return { server, core, workspace, source, local, plain, request, get, save, refreshWithPlainName };
}
