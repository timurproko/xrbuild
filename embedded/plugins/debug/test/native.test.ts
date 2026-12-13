// Optional hardware-free end-to-end test after building native/plugin-sdk/tests.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import test from 'node:test';
import { createRequire, register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { panelFixture } from './panel-fixture.mjs';
// @ts-ignore standalone browser modules
import { createDebugClient } from '../browser/client.mjs';
// @ts-ignore
import { createCards } from '../browser/cards.mjs';
import { FakeDocument } from './fake-dom.mjs';
const exe = process.env.XRB_PLUGIN_DEBUG_TEST_EXE;
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory, onTeardown } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
async function until(predicate: () => boolean, label: string) {
  const deadline = Date.now() + 5000;
  while (!predicate()) { if (Date.now() >= deadline) throw new Error(`Timed out: ${label}`); await new Promise(resolve => setTimeout(resolve, 10)); }
}
test('synthetic DLL -> native host callbacks -> channel -> Debug client -> generic metrics card', { skip: !exe }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'debug-native' });
  const panel = await panelFixture(root);
  onTeardown(t, () => panel.close());
  register(new URL('./http-loader.mjs', import.meta.url));
  const charts = await import(panel.base + '/charts/index.js');
  const host = spawn(exe!, ['--sample-server'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '', failure = '';
  host.stdout.on('data', bytes => { output += bytes; }); host.stderr.on('data', bytes => { failure += bytes; });
  host.on('error', error => { failure += error.message; });
  const client = createDebugClient(); let view: any;
  try {
    await until(() => output.includes('@channel ') || host.exitCode !== null || !!failure, 'native server startup');
    const url = output.match(/@channel (\S+)/)?.[1]; assert.ok(url, output + failure);
    const manifest = JSON.parse(await fs.readFile(new URL('../../input-hands/xrb-plugin.json', import.meta.url), 'utf8'));
    client.setPlugins([{ id: 'input-hands', title: manifest.title, enabled: true, topics: manifest.debugTopics.map((topic: any) => ({ ...topic, op: 'declare', topic: `plugin.input-hands.${topic.topic}` })) }]);
    const document = new FakeDocument(), root = document.createElement('div'); document.body.appendChild(root);
    const topic = 'plugin.input-hands.synthetic', cards = createCards(charts);
    assert.equal(cards.cardFor(topic, 'metrics'), cards.KINDS.metrics, 'no plugin-specific renderer');
    view = cards.mountCards(root, [topic], { client });
    client.connect(url);
    await until(() => Number(client.values.get(topic)?.sampleHz) > 0, 'measured sample rate');
    const values = client.values.get(topic);
    assert.ok(values.sampleHz > 0 && values.sampleHz <= 180); assert.ok(values.scenarioStep > 0);
    assert.equal(root.children[0].dataset.state, 'available');
    assert.match(root.textContent, /Synthetic samples/); assert.match(root.textContent, /Generated sample rate/); assert.match(root.textContent, /Scenario step/);
    assert.doesNotMatch(root.textContent, /not published|not selected/);
    // Removing the last card stops the native publisher, not just its renderer.
    view.dispose(); view = null;
    await new Promise(resolve => setTimeout(resolve, 350));
    const last = client.values.get(topic);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(client.values.get(topic), last);
  } finally {
    view?.dispose(); client.close(); host.stdin.end('stop\n');
    try { await until(() => host.exitCode !== null, 'clean native shutdown'); }
    finally { if (host.exitCode === null) host.kill(); }
  }
  assert.equal(host.exitCode, 0, failure);
});
