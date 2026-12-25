import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import test from 'node:test';
import { handAvailability, handAvailabilityByPlatform } from '../ui/shared/models/hand-availability.js';
import { resolveHandInput, type HandsState } from '../src/hands-state.ts';
import { HostRunner } from '../src/host-runner.ts';
import type { HandProvider, HandRegistry } from '../src/hand-providers.ts';
import { appSource } from './app-source.ts';

const nativePlugin: HandProvider = { owner: 'workspace:example', id: 'tracker', label: 'Example', transport: 'native', runtimeName: 'tracker', purpose: 'tracked', available: true, reason: 'Not started', aliases: [] };
const webxr: HandProvider = { owner: 'core', id: 'webxr', label: 'WebXR hands', transport: 'webxr', purpose: 'tracked', available: true, reason: 'Requires a supported browser', aliases: [] };
const chosen = (p: HandProvider | null) => ({ exists: true, provider: p ? { owner: p.owner, id: p.id } : null });
const unchosen = { exists: false, provider: null };
const state = (p: HandProvider | null): HandsState => ({ ...chosen(p), revision: 'r', raw: {}, profile: {} as HandsState['profile'] });
const registry = (providers: HandProvider[]): HandRegistry => ({ providers, revision: 'fixture', problems: [] });

test('a native plugin is available on Desktop only; Browser reports that it does not run there', () => {
  const both = handAvailabilityByPlatform(chosen(nativePlugin), [nativePlugin, webxr]);
  assert.equal(both.native.available, true); assert.equal(both.native.provider, nativePlugin);
  assert.equal(both.webxr.available, false); assert.equal(both.webxr.mismatch, true);
  assert.equal(both.webxr.reason, 'Example does not run in the browser');
});

test('WebXR hands are available in the browser only; Desktop keeps the explicit incompatibility', () => {
  const both = handAvailabilityByPlatform(chosen(webxr), [nativePlugin, webxr]);
  assert.equal(both.webxr.available, true); assert.equal(both.webxr.provider, webxr);
  assert.equal(both.native.available, false); assert.match(both.native.reason, /incompatible with native apps/);
});

test('without a choice each platform takes its only tracked provider, and no provider means none', () => {
  const both = handAvailabilityByPlatform(unchosen, [nativePlugin, webxr]);
  assert.equal(both.native.provider, nativePlugin); assert.equal(both.webxr.provider, webxr);
  const none = handAvailability(unchosen, [{ ...nativePlugin, purpose: 'synthetic' }], 'native');
  assert.equal(none.available, false); assert.equal(none.mismatch, false); assert.match(none.reason, /requires a provider choice/);
  assert.match(handAvailability(chosen(null), [nativePlugin], 'native').reason, /requires a provider choice/);
});

test('an unavailable or missing provider is unavailable everywhere and is never a platform mismatch', () => {
  const broken = { ...nativePlugin, available: false, reason: 'Input binary is missing' };
  for (const platform of ['native', 'webxr'] as const) {
    const answer = handAvailability(chosen(broken), [broken], platform);
    assert.equal(answer.available, false); assert.equal(answer.mismatch, false); assert.equal(answer.reason, 'Example: Input binary is missing');
    assert.match(handAvailability(chosen(nativePlugin), [webxr], platform).reason, /is missing; choose a provider/);
  }
});

test('a browser context skips a Desktop-only provider; a native context and real failures still refuse', () => {
  const skipped = resolveHandInput(['mouse', 'hand'], state(nativePlugin), registry([nativePlugin, webxr]), 'webxr');
  assert.deepEqual(skipped, { inputs: ['mouse'], input: 'none', source: null, policy: 'off', skipped: 'Example does not run in the browser' });
  assert.throws(() => resolveHandInput(['hand'], state(webxr), registry([nativePlugin, webxr]), 'native'), /incompatible with native apps/);
  const broken = { ...nativePlugin, available: false, reason: 'failed' };
  assert.throws(() => resolveHandInput(['hand'], state(broken), registry([broken, webxr]), 'webxr'), /Example: failed/);
  assert.equal(resolveHandInput(['hand'], state(webxr), registry([nativePlugin, webxr]), 'webxr').policy, 'webxr');
});

test('a browser preview starts and shows its panel notices once, first in its log', async () => {
  const runner = new HostRunner(async () => [], async () => {});
  const browser = Object.assign(new EventEmitter(), { pid: 12345, exitCode: null });
  await runner.startPreview({ projectId: 'app', projectDir: '.', flat: false, notices: ['Hands: Example does not run in the browser; running without hand input.'] }, 'built', async () => browser as unknown as ChildProcess);
  assert.equal(runner.state().projectId, 'app');
  assert.notEqual(runner.state().phase, 'idle');
  assert.deepEqual(runner.logLines().filter(line => line.includes('Hands:')), ['[panel] Hands: Example does not run in the browser; running without hand input.']);
  browser.emit('close', 0);
});

test('the app Hands preset carries no long unavailability sentence under it; its status pill explains', async () => {
  const fs = await import('node:fs/promises'), path = await import('node:path');
  const app = await appSource();
  assert.doesNotMatch(app, /runs here without hand input/);
  const section = await fs.readFile(path.resolve(import.meta.dirname, '../ui/features/settings/sections/hands.tsx'), 'utf8');
  assert.doesNotMatch(section, /<SelectField label="Preset"[^\n]*hint=/);
  assert.match(section, /<SelectField label="Preset"[^\n]*after=\{presetId \? <StatusChips/);
});
