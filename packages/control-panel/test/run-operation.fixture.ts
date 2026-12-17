// A panel with an inert host: every Run and preview goes through the real server and admission, and only the last step (the host
// process or the browser) is recorded instead of started.
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { mutateHandPresets, readHandPresetsState, writeHandPresetState } from '../src/hands-presets-state.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { runSettingsClient } from './run-settings.client.ts';

export const barrier = () => { let open!: () => void; const opened = new Promise<void>(resolve => { open = resolve; }); return { open, opened }; };
export async function runOperationFixture(t: TestContext, { debug = false } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'run-api' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert host; start intercepted');
  if (debug) await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(core, 'embedded/plugins/debug'), { recursive: true });
  const app = async (id: string, extra: object = {}) => {
    const dir = path.join(workspace, 'projects/unsorted', id);
    await write(path.join(dir, 'xrb-project.json'), { name: id, kind: 'app', entry: 'dist', ...extra }); await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>fixture</body></html>');
  };
  await app('desk', { inputs: ['mouse', 'keyboard'] }); await app('page', { target: 'webxr', inputs: ['mouse', 'keyboard'] }); await app('glasses', { target: 'webxr', platform: 'headset', inputs: ['hand'] });
  const port = await freePort(), server = createServer({ repo: core, workspace, port }), panel = server.panel as any;
  const trackers = { native: true };
  panel.nativeProviders = async () => ({ providers: trackers.native ? [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'inert' }] : [], rejected: [], error: null });
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening');
  const idle = () => { panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); };
  onTeardown(t, async () => { idle(); await server.close(); });
  const started: any[] = [], opened: any[] = [], start = panel.runner.start.bind(panel.runner);
  panel.runner.start = async (request: any) => { const file = request.hostArgs.find((arg: string) => arg.startsWith('--config=')).slice(9); started.push({ request, config: JSON.parse(await fs.readFile(file, 'utf8')) }); panel.runner.s = { ...panel.runner.s, phase: 'running', projectId: request.projectId, startedMs: started.length }; };
  panel.launchBrowser = async (url: string, _port: number, placement: unknown, fullscreen: boolean) => { opened.push({ url, placement, fullscreen }); return { once() {}, on() {}, exitCode: null, pid: 1 }; };
  const tracker = async (name: string, id: string, size: number) => {
    const list = await mutateHandPresets(core, workspace, 'add', undefined, { name, revision: (await readHandPresetsState(core, workspace)).revision });
    await writeHandPresetState(core, workspace, list.selected, list.revision, () => ({ provider: { owner: 'core', id }, sizeFactor: size })); return list.selected;
  };
  const client = runSettingsClient(`http://127.0.0.1:${port}`);
  const hold = () => { const gate = barrier(); return { gate, job: panel.jobs.start('web-build', 'desk', 'rebuild: desk', () => gate.opened) }; };
  const done = async (id: number) => panel.jobs.wait(panel.jobs.get(id));
  return { core, workspace, server, panel, client, started, opened, start, trackers, tracker, idle, hold, done };
}
export const flag = (request: any, name: string) => request.hostArgs.find((arg: string) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
