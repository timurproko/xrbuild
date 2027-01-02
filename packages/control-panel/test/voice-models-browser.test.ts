import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('approved Models dialog requires acceptance and keeps settings available while the fixture downloads', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const voice = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/app.json'), 'utf8'));
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'], componentLibraries: voice.componentLibraries }, libraries: { 'voice-assistant': voice.componentLibrary } });
  const data = await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/test/speech/clips/en-color-blue.wav'));
  const url = 'https://huggingface.co/test/recorded-english';
  const file = { id: 'speech-en-ru-uk', url, path: 'speech-models/en-color-blue.wav', size: 61518,
    sha256: '5bc09bf170d94138bb20cefd6b2bef8da91d24085ba4f7e789f0d38a62c41086', license: 'fixture', languages: ['en', 'ru', 'uk'] };
  const catalogue = path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json');
  await fs.mkdir(path.dirname(catalogue), { recursive: true });
  await fs.writeFile(catalogue, JSON.stringify({ version: 1, files: [file] }));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const host = createServer((_req, res) => { res.write(data.subarray(0, 1024)); void gate.then(() => res.end(data.subarray(1024))); });
  await new Promise<void>(resolve => host.listen(0, '127.0.0.1', resolve));
  t.after(() => { release(); return new Promise<void>((resolve, reject) => host.close(error => error ? reject(error) : resolve())); });
  const address = host.address(); assert.ok(address && typeof address !== 'string');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => originalFetch(input === url ? `http://127.0.0.1:${address.port}/recording` : input, init);
  t.after(() => { globalThis.fetch = originalFetch; });
  if (process.env.XRB_PROOF_DIR) await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    try {
      await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1000, deviceScaleFactor: 1, mobile: false });
      const capture = async (name: string) => {
        if (!process.env.XRB_PROOF_DIR) return;
        const image = await send('Page.captureScreenshot', { format: 'png' });
        await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, name), Buffer.from(image.data, 'base64'));
      };
      const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      const tab = (name: string) => evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-${name}"]').click()`);
      await until(`!!document.querySelector('[role="tab"][id^="app-subtab-"]')`);
      await tab('performanceTab');
      const models = `document.querySelector('[aria-label="Models"]')`;
      await until(`${models}?.textContent.includes('Prerequisite')`);
      await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      assert.match(await evaluate(`${models}.textContent`), /Speech packs 0\.1 MB/);
      // Four small tabs, no Voice switch, and the missing models put the dot on Performance and on the card's tab.
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role="tab"][id^="app-subtab-"]')].map(tab => [tab.textContent, tab.dataset.dot ?? null])`),
        [['General', null], ['Audio', null], ['Performance', 'warning'], ['Debug', null]]);
      assert.equal(await evaluate(`!!document.querySelector('[name="componentSettings.bundled:voice-assistant.voice"]')`), false);
      assert.equal(await evaluate(`document.querySelector('.app-settings-card [role="tab"][data-dot]:not([id^="app-subtab-"])')?.dataset.dot ?? null`), 'warning');
      await capture('voice-models-fixture-missing.png');
      await evaluate(`(() => { const original = window.fetch; window.voicePosts = 0; window.fetch = (...args) => { if (String(args[0]).endsWith('/voice-models') && args[1]?.method === 'POST') window.voicePosts++; return original(...args); }; })()`);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!Array.from(document.querySelectorAll('dialog')).find(d => d.open && d.textContent.includes('Download voice models?'))`);
      assert.equal(await evaluate(`document.querySelector('dialog[open] a').href`), 'https://ai.google.dev/gemma/terms');
      assert.match(await evaluate(`document.querySelector('dialog[open]').textContent`), /en-ru-uk \(0\.1 MB\)/);
      assert.match(await evaluate(`document.querySelector('dialog[open]').textContent`), /TinyASR is Apache-2\.0/);
      await capture('voice-models-fixture-terms.png');
      await evaluate(`Array.from(document.querySelectorAll('dialog[open] button')).find(b => b.textContent.trim() === 'Cancel').click()`);
      await until(`!document.querySelector('dialog[open]')`);
      assert.equal(await evaluate('window.voicePosts'), 0);
      assert.equal(f.server.panel.jobs.list().some(job => job.kind === 'voice-model-download'), false);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!document.querySelector('dialog[open]')`);
      await evaluate(`Array.from(document.querySelectorAll('dialog[open] button')).find(b => b.textContent.trim() === 'Accept and download').click()`);
      await until(`${models}.textContent.includes('Downloading voice models')`);
      await until(`document.querySelector('[data-status-working]')?.textContent.includes('%')`);
      assert.equal(await evaluate(`document.querySelector('[data-status-working]').dataset.tooltip`), 'Downloading voice models is running: Jobs shows its progress');
      await capture('voice-models-fixture-downloading.png');
      await tab('generalTab');
      await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-generalTab"]').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await capture('voice-models-fixture-general.png');
      const listening = `document.querySelector('.app-settings-card [name="componentSettings.bundled:voice-assistant.listening"]')`;
      await evaluate(`${listening}.parentElement.querySelector('.dropdown-btn').click()`);
      await until(`!!Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Push to talk')`);
      await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Push to talk').click()`);
      await until(`${listening}?.value === 'push'`);
      await tab('performanceTab');
      assert.ok(await evaluate(`${models}.textContent.includes('Downloading voice models')`));
      await evaluate(`(() => { const original = window.fetch; window.fetch = (...args) => { const result = original(...args); if (String(args[0]).endsWith('/voice-models') && !args[1]?.method) return result.then(async response => { const status = await response.clone().json(); if (!status.job && !status.missing.length) await new Promise(resolve => setTimeout(resolve, 2200)); return response; }); return result; }; })()`);
      release();
      await until(`!!${models}.querySelector('button[aria-label="Open models folder"]')`);
      assert.match(await evaluate(`${models}.textContent`), /Speech packs 0\.1 MB/);
      assert.equal(await evaluate(`${models}.textContent.includes('On this PC')`), false);
      assert.equal(await evaluate(`${models}.querySelector('button').getAttribute('aria-label')`), 'Open models folder');
      await capture('voice-models-fixture-ready.png');
      await evaluate(`(() => { const original = window.fetch; window.folderPosts = 0; window.fetch = (...args) => { if (String(args[0]).endsWith('/voice-models/open-folder') && args[1]?.method === 'POST') { window.folderPosts++; return Promise.resolve(new Response('{}', { status: 200 })); } return original(...args); }; })()`);
      await evaluate(`${models}.querySelector('button').click()`);
      assert.equal(await evaluate('window.folderPosts'), 1);
      assert.deepEqual(await fs.readFile(path.join(f.workspace, 'models/voice-assistant', file.path)), data);
      await fs.rm(path.join(f.workspace, 'models/voice-assistant', file.path));
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`${models}?.textContent.includes('Prerequisite')`);
      assert.equal(await evaluate(`${models}.querySelector('a').href`), 'https://ai.google.dev/gemma/terms');
      assert.equal(await evaluate(`${models}.querySelector('a').classList.contains('ds-button-link')`), false);
      assert.equal(await evaluate(`${models}.querySelector('a').getClientRects().length`), 1);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!${models}.querySelector('button[aria-label="Open models folder"]')`);
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false);
      assert.deepEqual(await fs.readFile(path.join(f.workspace, 'models/voice-assistant', file.path)), data);
      // When its retries end, the row keeps the reason beside Download, also after a reload, until the next press.
      await fs.rm(path.join(f.workspace, 'models/voice-assistant', file.path));
      f.server.panel.voiceRetryDelays = [0];
      let requests = 0;
      globalThis.fetch = (input, init) => input === url ? (requests++, Promise.reject(new TypeError('fetch failed', { cause: new Error('read ECONNRESET') }))) : originalFetch(input, init);
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`${models}?.textContent.includes('Prerequisite')`);
      await evaluate(`${models}.querySelector('button').click()`);
      const reason = JSON.stringify('The connection was reset (2 tries)');
      await until(`${models}.querySelector('.field-error')?.textContent === ${reason}`);
      assert.equal(requests, 2);
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false);
      assert.equal(await evaluate(`${models}.querySelector('button').textContent.trim()`), 'Download');
      await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await capture('voice-models-fixture-failed.png');
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      await until(`${models}?.querySelector('.field-error')?.textContent === ${reason}`);
      await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await capture('voice-models-fixture-failed-reloaded.png');
      globalThis.fetch = (input, init) => originalFetch(input === url ? `http://127.0.0.1:${address.port}/recording` : input, init);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!${models}.querySelector('button[aria-label="Open models folder"]')`);
      assert.equal(await evaluate(`!!${models}.querySelector('.field-error')`), false);
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false);
    } finally { release(); }
  });
});

test('approved Models row follows saved language selection and shows the real catalogue sizes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const voice = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/app.json'), 'utf8'));
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'], componentLibraries: voice.componentLibraries }, libraries: { 'voice-assistant': voice.componentLibrary } });
  const catalogue = path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json');
  await fs.mkdir(path.dirname(catalogue), { recursive: true });
  await fs.copyFile(path.join(REPO, 'embedded/projects/core/voice-assistant/voice-files.json'), catalogue);
  if (process.env.XRB_PROOF_DIR) await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1000, deviceScaleFactor: 1, mobile: false });
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[role="tab"][id^="app-subtab-"]')`);
    await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-performanceTab"]').click()`);
    const models = `document.querySelector('[aria-label="Models"]')`;
    await until(`${models}?.textContent.includes('725.3 MB')`);
    const text = await evaluate(`${models}.textContent`);
    for (const part of ['Speech packs 97.5 MB', 'Language detection 3.9 MB', 'Voice detection 1.9 MB', 'Commands model and tokenizer 590.8 MB', 'Commands runtime 29.5 MB', 'Speech runtime 1.8 MB']) assert.ok(text.includes(part), part);
    await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
    if (process.env.XRB_PROOF_DIR) {
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'voice-models-real-catalogue-missing.png'), Buffer.from(image.data, 'base64'));
    }
    await until(`!!document.querySelector('#run-dock button:not([data-run-pause])') && !document.querySelector('#run-dock button:not([data-run-pause])').disabled`);
    await evaluate(`document.querySelector('#run-dock button:not([data-run-pause])').click()`);
    await until(`!!document.querySelector('dialog[open]')`);
    if (process.env.XRB_PROOF_DIR) {
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, process.env.XRB_PROOF_BEFORE ? 'voice-run-refusal-before.png' : 'voice-run-refusal-after.png'), Buffer.from(image.data, 'base64'));
    }
    assert.match(await evaluate(`document.querySelector('dialog[open]').textContent`), /Voice models for launcher are not on this PC\. Download them in the App card's Models row\./);
    await evaluate(`document.querySelector('dialog[open] button').click()`);
    await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-audioTab"]').click()`);
    const languages = `document.querySelector('.app-settings-card [name="componentSettings.bundled:voice-assistant.languages"]')`;
    await evaluate(`${languages}.parentElement.querySelector('.dropdown-btn').click()`);
    await until(`!!Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Polish')`);
    await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Polish').click()`);
    await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-performanceTab"]').click()`);
    await until(`${models}?.textContent.includes('693.5 MB')`);
    assert.match(await evaluate(`${models}.textContent`), /Speech packs 65\.7 MB/);
  });
});
