import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { VOICE_CLIP } from './voice-clip.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const SUBTABS = `[...document.querySelectorAll('[role="tab"][id^="app-subtab-"]')].map(tab => [tab.textContent, tab.dataset.dot ?? null])`;
// The App card's section tabs that carry a dot (the small tabs inside a section are not counted).
const SECTION_DOTS = `[...document.querySelectorAll('.app-settings-card [role="tab"][data-dot]:not([id^="app-subtab-"])')].map(tab => tab.textContent)`;
const PLAY = `document.querySelector('#run-dock button:not([data-run-pause])')`;

test('approved Models tab: missing, download with the terms, downloading and ready, with Play held until the models are on this PC', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const voice = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/app.json'), 'utf8'));
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'], componentLibraries: voice.componentLibraries }, libraries: { 'voice-assistant': voice.componentLibrary } });
  const { data } = VOICE_CLIP;
  const url = 'https://huggingface.co/test/recorded-english';
  const file = { id: 'speech-en-ru-uk', url, path: 'speech-models/en-color-blue.wav', size: VOICE_CLIP.size,
    sha256: VOICE_CLIP.sha256, license: 'fixture', languages: ['en', 'ru', 'uk'] };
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
      const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${expr}: ${JSON.stringify(await evaluate(expr))}`); };
      const tab = (name: string) => evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-${name}"]').click()`);
      const open = async () => {
        await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
        await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
        await until(`!!document.querySelector('[role="tab"][id^="app-subtab-"]')`);
        await tab('modelsTab');
      };
      const models = `document.querySelector('[aria-label="Voice models"]')`;
      // Missing: yellow, with its size, its parts and the terms; a dot on Models and on the section that holds it, nowhere
      // else; Play off, naming what is missing and where.
      await open();
      await until(`${models}?.textContent.includes('not on this PC')`);
      assert.match(await evaluate(`${models}.textContent`), /Voice models for this app are not on this PC: 0\.1 MB · Speech packs 0\.1 MB/);
      assert.equal(await evaluate(`${models}.textContent.includes('Prerequisite')`), false);
      assert.equal(await evaluate(`${models}.querySelector('.item').classList.contains('tone-warn')`), true);
      assert.equal(await evaluate(`!!document.querySelector('[data-prerequisites]')`), false, 'an app has no Prerequisites block');
      await until(`JSON.stringify(${SUBTABS}) === ${JSON.stringify(JSON.stringify([['General', null], ['Audio', null], ['Performance', null], ['Models', 'warning'], ['Debug', null]]))}`);
      assert.deepEqual(await evaluate(SECTION_DOTS), ['Voice Assistant']);
      await until(`${PLAY}?.disabled && ${PLAY}.dataset.tooltip === 'Voice models not ready: see Voice Assistant > Models'`);
      await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await capture('voice-models-missing.png');
      // Download asks once, in one sentence with the terms linked in it; the rest is in the log block under it.
      await evaluate(`(() => { const original = window.fetch; window.voicePosts = 0; window.fetch = (...args) => { if (String(args[0]).endsWith('/voice-models') && args[1]?.method === 'POST') window.voicePosts++; return original(...args); }; })()`);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!Array.from(document.querySelectorAll('dialog')).find(d => d.open && d.textContent.includes('Download voice models?'))`);
      assert.equal(await evaluate(`document.querySelector('#ask-message').textContent`), 'Download 0.1 MB and accept the Gemma Terms of Use.');
      assert.deepEqual(await evaluate(`[document.querySelector('#ask-message a').id, document.querySelector('#ask-message a').textContent, document.querySelector('#ask-message a').href]`),
        ['ask-link', 'Gemma Terms of Use', 'https://ai.google.dev/gemma/terms']);
      const details = await evaluate(`document.querySelector('#ask-details').hidden ? null : document.querySelector('#ask-details').textContent`);
      assert.match(details, /Speech packs 0\.1 MB: en-ru-uk \(0\.1 MB\)/);
      assert.match(details, /TinyASR is Apache-2\.0\. FunctionGemma is provided under the Gemma Terms of Use\./);
      assert.match(details, /The files are shared by voice apps on this PC\./);
      assert.deepEqual(await evaluate(`[document.querySelector('#ask-ok').textContent, document.querySelector('#ask-cancel').textContent]`), ['Download', 'Cancel']);
      await capture('voice-models-dialog.png');
      await evaluate(`document.querySelector('#ask-cancel').click()`);
      await until(`!document.querySelector('dialog[open]')`);
      assert.equal(await evaluate('window.voicePosts'), 0);
      assert.equal(f.server.panel.jobs.list().some(job => job.kind === 'voice-model-download'), false);
      // Downloading: its progress and Cancel; the dots stay and Play stays off until the files are in; the bar says Downloading.
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!document.querySelector('dialog[open]')`);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`${models}.textContent.includes('Downloading voice models')`);
      assert.equal(await evaluate(`${models}.querySelector('button').textContent`), 'Cancel');
      await until(`/^Downloading \\d+%$/.test(document.querySelector('[data-status-working]')?.textContent.trim() ?? '')`);
      assert.equal(await evaluate(`document.querySelector('[data-status-working]').dataset.tooltip`), 'Downloading voice models is running: Jobs shows its progress');
      assert.deepEqual(await evaluate(SUBTABS), [['General', null], ['Audio', null], ['Performance', null], ['Models', 'warning'], ['Debug', null]]);
      assert.deepEqual(await evaluate(SECTION_DOTS), ['Voice Assistant']);
      assert.equal(await evaluate(`${PLAY}.disabled`), true);
      await capture('voice-models-downloading.png');
      // Settings stay usable while the models download.
      await tab('generalTab');
      const listening = `document.querySelector('.app-settings-card [name="componentSettings.bundled:voice-assistant.listening"]')`;
      await evaluate(`${listening}.parentElement.querySelector('.dropdown-btn').click()`);
      await until(`!!Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Push to talk')`);
      await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Push to talk').click()`);
      await until(`${listening}?.value === 'push'`);
      await tab('modelsTab');
      assert.ok(await evaluate(`${models}.textContent.includes('Downloading voice models')`));
      // Ready: green with the size, the parts and the folder; no dot anywhere, and Play is on.
      release();
      await until(`!!${models}.querySelector('button[aria-label="Open models folder"]')`);
      assert.match(await evaluate(`${models}.textContent`), /0\.1 MB · Speech packs 0\.1 MB/);
      assert.equal(await evaluate(`${models}.textContent.includes('not on this PC') || ${models}.textContent.includes('On this PC')`), false);
      assert.equal(await evaluate(`${models}.querySelector('.item').classList.contains('tone-ok')`), true);
      await until(`JSON.stringify(${SUBTABS}) === ${JSON.stringify(JSON.stringify([['General', null], ['Audio', null], ['Performance', null], ['Models', null], ['Debug', null]]))}`);
      assert.deepEqual(await evaluate(SECTION_DOTS), []);
      await until(`!${PLAY}.disabled && ${PLAY}.dataset.tooltip === 'Start'`);
      await capture('voice-models-ready.png');
      await evaluate(`(() => { const original = window.fetch; window.folderPosts = 0; window.fetch = (...args) => { if (String(args[0]).endsWith('/voice-models/open-folder') && args[1]?.method === 'POST') { window.folderPosts++; return Promise.resolve(new Response('{}', { status: 200 })); } return original(...args); }; })()`);
      await evaluate(`${models}.querySelector('button').click()`);
      assert.equal(await evaluate('window.folderPosts'), 1);
      assert.deepEqual(await fs.readFile(path.join(f.workspace, 'models/voice-assistant', file.path)), data);
      // Once the terms are accepted, Download starts at once.
      await fs.rm(path.join(f.workspace, 'models/voice-assistant', file.path));
      await open();
      await until(`${models}?.textContent.includes('not on this PC')`);
      assert.equal(await evaluate(`${models}.querySelector('a').href`), 'https://ai.google.dev/gemma/terms');
      assert.equal(await evaluate(`${models}.querySelector('a').getClientRects().length`), 1);
      await until(`${PLAY}?.disabled`);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!${models}.querySelector('button[aria-label="Open models folder"]')`);
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false);
      await until(`!${PLAY}.disabled`);
      // When its retries end, the block keeps the reason beside Download, also after a reload, until the next press; Play
      // stays off.
      await fs.rm(path.join(f.workspace, 'models/voice-assistant', file.path));
      f.server.panel.voiceRetryDelays = [0];
      let requests = 0;
      globalThis.fetch = (input, init) => input === url ? (requests++, Promise.reject(new TypeError('fetch failed', { cause: new Error('read ECONNRESET') }))) : originalFetch(input, init);
      await open();
      await until(`${models}?.textContent.includes('not on this PC')`);
      await evaluate(`${models}.querySelector('button').click()`);
      const reason = JSON.stringify('The connection was reset (2 tries)');
      await until(`${models}.querySelector('.field-error')?.textContent === ${reason}`);
      assert.equal(requests, 2);
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false);
      assert.equal(await evaluate(`${models}.querySelector('button').textContent.trim()`), 'Download');
      await until(`${PLAY}.disabled && ${PLAY}.dataset.tooltip === 'Voice models not ready: see Voice Assistant > Models'`);
      assert.deepEqual(await evaluate(SUBTABS), [['General', null], ['Audio', null], ['Performance', null], ['Models', 'warning'], ['Debug', null]]);
      await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await capture('voice-models-failed.png');
      await open();
      await until(`${models}?.querySelector('.field-error')?.textContent === ${reason}`);
      globalThis.fetch = (input, init) => originalFetch(input === url ? `http://127.0.0.1:${address.port}/recording` : input, init);
      await evaluate(`${models}.querySelector('button').click()`);
      await until(`!!${models}.querySelector('button[aria-label="Open models folder"]')`);
      assert.equal(await evaluate(`!!${models}.querySelector('.field-error')`), false);
      assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false);
    } finally { release(); }
  });
});

test('approved Models tab follows saved language selection and shows the real catalogue sizes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const voice = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/app.json'), 'utf8'));
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'], componentLibraries: voice.componentLibraries }, libraries: { 'voice-assistant': voice.componentLibrary } });
  const catalogue = path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json');
  await fs.mkdir(path.dirname(catalogue), { recursive: true });
  await fs.copyFile(path.join(REPO, 'embedded/projects/core/voice-assistant/voice-files.json'), catalogue);
  if (process.env.XRB_PROOF_DIR) await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1000, deviceScaleFactor: 1, mobile: false });
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(`${expr}: ${JSON.stringify(await evaluate(expr))}`); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[role="tab"][id^="app-subtab-"]')`);
    await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-modelsTab"]').click()`);
    const models = `document.querySelector('[aria-label="Voice models"]')`;
    await until(`${models}?.textContent.includes('725.3 MB')`);
    const text = await evaluate(`${models}.textContent`);
    for (const part of ['Speech packs 97.5 MB', 'Language detection 3.9 MB', 'Voice detection 1.9 MB', 'Commands model and tokenizer 590.8 MB', 'Commands runtime 29.5 MB', 'Speech runtime 1.8 MB']) assert.ok(text.includes(part), part);
    // Play waits for the models instead of refusing the run with an error.
    await until(`${PLAY}?.disabled && ${PLAY}.dataset.tooltip === 'Voice models not ready: see Voice Assistant > Models'`);
    await evaluate(`${models}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
    if (process.env.XRB_PROOF_DIR) {
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'voice-models-real-catalogue-missing.png'), Buffer.from(image.data, 'base64'));
    }
    await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-audioTab"]').click()`);
    const languages = `document.querySelector('.app-settings-card [name="componentSettings.bundled:voice-assistant.languages"]')`;
    await evaluate(`${languages}.parentElement.querySelector('.dropdown-btn').click()`);
    await until(`!!Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Polish')`);
    await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).find(o => o.textContent.trim() === 'Polish').click()`);
    await evaluate(`document.querySelector('[role="tab"][id^="app-subtab-"][id$="-modelsTab"]').click()`);
    await until(`${models}?.textContent.includes('693.5 MB')`);
    assert.match(await evaluate(`${models}.textContent`), /Speech packs 65\.7 MB/);
  });
});
