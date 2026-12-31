import fs from 'node:fs/promises';
import path from 'node:path';
import { handProfile } from '@app/runtime/core';
import { REPO } from '../src/env.ts';
import { LiveHands } from '../src/hands-live.ts';
import { freePort } from '../src/host-runner.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { createServer } from '../src/server.ts';

/** A panel with neutral projects sharing a preset. Inject host status, never start a device or host. */
export async function handPresetStatusFixture(workspace: string, uiDir?: string) {
  for (const [id, name] of [['example', 'Example App'], ['other', 'Other App']]) {
    const project = path.join(workspace, 'projects/unsorted', id);
    await fs.mkdir(project, { recursive: true });
    await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name, kind: 'app', entry: '.', display: 'desktop', inputs: ['hand'] }));
    await fs.writeFile(path.join(project, 'index.html'), `<title>${name}</title>`);
  }
  const source = { owner: 'core', id: 'simulated' };
  await saveHandsState(REPO, workspace, source, (await readHandsState(REPO, workspace)).revision);
  const app = createServer({ repo: REPO, workspace, port: await freePort(), developerMode: true, uiDir });
  const panel = app.panel as any;
  panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  panel.nativeProviders = async () => ({ providers: [{ name: 'desktop', role: 'display', builtin: true }, { name: 'simulated', role: 'input', builtin: true, version: '1' }], rejected: [], error: null });
  const close = async () => {
    if (panel.runner.busy) panel.runner.set({ phase: 'idle', status: null });
    await app.close();
  };
  try {
    await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
    const request = async (route: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => {
      const response = await fetch(new URL(route, app.url), { method, ...(body === undefined ? {} : { headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
      if (!response.ok) throw new Error(`${route}: ${response.status} ${await response.text()}`);
      return response.json();
    };
    const presetName = 'Tracking preset';
    const { revision } = await request('/api/hands/presets');
    const { selected: presetId } = await request('/api/hands/presets', { name: presetName, revision });
    let next = 0;
    const begin = (projectId = 'example', launchPreset = presetId, postprocessing?: unknown) => {
      const live = new LiveHands(handProfile({}), 'a'.repeat(64));
      const projectName = projectId === 'example' ? 'Example App' : 'Other App';
      panel.activeHandSource = source;
      panel.activeHandPresetId = launchPreset;
      panel.runHandsDelivery.setLiveHands(live, postprocessing, { projectId, projectName, presetId: launchPreset, presetName });
      panel.runner.set({ projectId, projectName, handPresetId: launchPreset, phase: 'running', status: null, startedMs: Date.now() + next++, capture: { epoch: live.envelope.runId, enabledKinds: [], changedAtMs: 0 } });
      return live.envelope.runId;
    };
    const report = (handState: string, handsHz = handState === 'running' ? 45 : 0) => panel.runner.onHostLine(`@status ${JSON.stringify({ uptimeS: 1, pageFps: 60, frameMs: 16.7, handsHz, handState, hands: 0, clients: 1 })}`);
    const stopping = () => panel.runner.set({ phase: 'stopping' });
    const stop = () => panel.runner.set({ phase: 'idle', status: null });
    return { app, begin, report, stopping, stop, close, presetId, request };
  } catch (error) { await close(); throw error; }
}
