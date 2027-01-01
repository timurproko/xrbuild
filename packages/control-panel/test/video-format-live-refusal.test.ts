// Intent: XR2-979 review. The running display host's own refusal (its rendering GPU) outranks the idle capability probe in BOTH places the
// probe is read: the Recorder's Video format setting and the grouped formats route. With no app running the probe still serves Settings.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { EventHub } from '../src/http.ts';
import { Panel } from '../src/panel.ts';

const INTEL = 'Intel Quick Sync recording is not available in this release.';

async function wired(t: import('node:test').TestContext) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'video-live-refusal' }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core, { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  const panel = new Panel(core, workspace, new EventHub());
  // The Panel closes before the runner's own temporary scope removes, or keeps, its folder.
  onTeardown(t, () => panel.beginDisposal());
  // The idle probe disagrees with the live host: it offers H.264 for another adapter.
  (panel as unknown as { videoFormatsFeature: unknown }).videoFormatsFeature = {
    offered: async () => ({ formats: ['h264'], reason: undefined }),
    choices: async () => ({ options: [{ value: 'h264', label: 'MP4 · H.264', detail: 'Plays everywhere' }] }),
  };
  const runner = panel.runner as unknown as { s: { phase: string; status: unknown }; host: unknown };
  const live = (status: unknown) => { runner.s.phase = 'running'; runner.s.status = status; runner.host = {}; };
  // The Recorder setting reads the core's choices through the plugin host's seam, the route the settings page calls.
  const seam = (panel as unknown as { pluginsHost(): { coreConfigChoices(plugin: string, key: string): Promise<unknown> | null } }).pluginsHost();
  const choices = () => seam.coreConfigChoices('bundled:hand-recorder', 'videoFormat');
  return { panel, live, choices, formats: () => panel.screenshotService.videoFormats() };
}

test('Settings and the formats route both take the running host\'s refusal over a probe that offers a format', async t => {
  const { live, choices, formats } = await wired(t);
  assert.deepEqual(await formats(), { formats: ['h264'], reason: undefined }, 'no app running: the idle probe still serves');
  assert.deepEqual(await choices(), { options: [{ value: 'h264', label: 'MP4 · H.264', detail: 'Plays everywhere' }] });
  live({ videoCapture: true, videoOff: INTEL });
  assert.deepEqual(await formats(), { formats: [], reason: INTEL });
  assert.deepEqual(await choices(), { options: [], problem: INTEL });
  live({ videoCapture: true });
  assert.deepEqual(await formats(), { formats: ['h264'], reason: undefined }, 'a host that does not refuse leaves the probe\'s offer');
});
