import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// A packager whose tools need setup (a headset packager's JDK, SDK and build tool) is checked on every platform or app
// switch. The very first check shows a disabled, busy Setup with why on hover and a hint, never a plain disabled button;
// a re-check of a packager last known to need setup keeps Setup pressable and opens the remembered checklist at once.
test('Setup is never a plain disabled button: the first check is busy with a tooltip and a hint; a re-check opens the remembered checklist at once', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'setup-recheck-browser-'));
  for (const [folder, name] of [['setup-app', 'Setup app'], ['other-app', 'Other app']]) {
    const project = path.join(workspace, 'projects/Apps', folder);
    await fs.mkdir(path.join(project, 'dist'), { recursive: true });
    await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name, kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
    await fs.writeFile(path.join(project, 'dist/index.html'), `<title>${name}</title>`);
  }
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  const steps = [{ id: 'jdk', label: 'Java JDK', state: 'missing' as const }, { id: 'sdk', label: 'Android SDK', state: 'missing' as const }];
  const checked = { ...packager, setup: async () => {}, setupStatus: async () => ({ state: 'setup-required' as const, reason: 'Install the tools first', steps }) };
  server.panel.packagers = { found: [{ dir: repo, packager: checked as any }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // Every tools check is held until the test releases it.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch; window.__held = [];
        window.__release = () => { const held = window.__held; window.__held = []; held.forEach(r => r()); };
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith('/package/setup-status')) await new Promise(r => window.__held.push(r));
          return originalFetch(...args);
        };
      ` });
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(`${message}: ${await evaluate(`document.querySelector('.package-action, #act-package-setup, #act-package')?.outerHTML ?? ''`)}`); };
      const pick = (name: string) => evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === ${JSON.stringify(name)}).click()`);
      await pick('Setup app');
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);

      // First check, held: a disabled, busy Setup with why on hover and the spinner after it, and no hint line repeating it.
      await until(`window.__held.length > 0 && !!document.querySelector('#act-package-setup[aria-busy="true"]')`, 'the first check shows a busy Setup button');
      const first: any = await evaluate(`(() => { const b = document.querySelector('#act-package-setup'), wrap = b.closest('[data-package-setup-checking]'), hint = document.querySelector('[data-package-setup-hint]');
        return { text: b.textContent.trim(), spinner: !b.querySelector('.xrb-spinner') && b.nextElementSibling?.matches('.xrb-busy-after[role="status"]') && b.nextElementSibling.getBoundingClientRect().left >= b.getBoundingClientRect().right, tooltip: wrap?.dataset.tooltip ?? '', focusable: wrap?.tabIndex === 0, hint: !!hint, checkingLine: /Checking the .+ tools\./.test(document.querySelector('.project-actions')?.closest('section, .card')?.innerText ?? '') }; })()`);
      assert.equal(first.text, 'Setup', 'the disabled button keeps its own name; Checking… is only the spinner');
      assert.ok(first.spinner, 'the busy button keeps its label; the shared spinner follows it on the right');
      const place: any = await evaluate(`(() => { const b = document.querySelector('#act-package-setup'), s = b.nextElementSibling.getBoundingClientRect(), r = b.getBoundingClientRect();
        return { gap: s.left - r.right, rowGap: parseFloat(getComputedStyle(b.closest('.project-actions')).columnGap), offset: Math.abs((s.top + s.height / 2) - (r.top + r.height / 2)) }; })()`);
      assert.ok(place.gap > 0 && Math.abs(place.gap - place.rowGap) < 0.5, `the spinner keeps the row's gap after the button (${place.gap} vs ${place.rowGap})`);
      assert.ok(place.offset < 0.5, `the spinner is centred on the button (${place.offset}px off)`);
      assert.match(first.tooltip, /^Checking the .+ tools\. Setup or Build is ready when the check is done\.$/, 'the busy button says why on hover');
      assert.ok(first.focusable, 'the tooltip is reachable by keyboard');
      assert.equal(first.hint, false, 'no hint line under the button');
      assert.equal(first.checkingLine, false, 'no "Checking the … tools." text beside the button');
      await evaluate(`window.__release()`);
      await until(`document.querySelector('#act-package-setup')?.disabled === false && document.querySelector('#act-package-setup').textContent.trim() === 'Setup'`, 'the answered check enables Setup');
      assert.equal(await evaluate(`!!document.querySelector('[data-package-setup-hint]')`), false, 'the hint goes once the check has answered');

      // A re-check (switching apps and back), held: Setup stays pressable and opens the remembered checklist at once.
      await pick('Other app'); await sleep(200); await pick('Setup app');
      await until(`window.__held.length > 0`, 'switching back checks the tools again');
      await until(`!!document.querySelector('#act-package-setup')`, 'the Build tab shows Setup');
      const again: any = await evaluate(`(() => { const b = document.querySelector('#act-package-setup'); return { text: b.textContent.trim(), disabled: b.disabled, busy: b.getAttribute('aria-busy') }; })()`);
      assert.deepEqual(again, { text: 'Setup', disabled: false, busy: null }, 'a packager last known to need setup keeps Setup pressable while it is checked again');
      await evaluate(`document.querySelector('#act-package-setup').click()`);
      await until(`!!document.querySelector('dialog[data-package-setup]')?.open`, 'the press opens the checklist at once, while the check is still held');
      assert.ok(await evaluate(`window.__held.length > 0`), 'the check had not answered when the checklist opened');
      assert.match(await evaluate(`document.querySelector('dialog[data-package-setup] [data-package-steps]').textContent`) as string, /Java JDK[\s\S]*Android SDK/, 'the remembered steps show');
      await evaluate(`window.__release()`);
      await sleep(300);
      assert.ok(await evaluate(`document.querySelector('dialog[data-package-setup]').open`), 'the checklist stays open and updates when the check lands');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
