import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('a focused field and an open dropdown keep one selection ring while hovered, and a chosen platform answers hover', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'focus-ring-browser' });
  const project = path.join(workspace, 'projects/Apps/focus-ring');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Focus ring', kind: 'app', entry: 'dist', display: 'desktop', inputs: [], scripts: { dev: 'dev' }, plugins: { 'desktop-package': { id: 'FocusRing' } } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Focus ring</title>');
  await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ name: 'focus-ring', private: true, scripts: { dev: 'vite' } }));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Focus ring').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#detail input[type="text"], #detail input:not([type])')`, 'the Build tab shows the package fields');
      // A dropdown in its open state, styled by the panel's own rules.
      await evaluate(`document.body.insertAdjacentHTML('beforeend', '<div class="dropdown" id="ring-dropdown" style="position:fixed;left:20px;bottom:20px;width:200px"><button type="button" class="dropdown-btn" aria-expanded="true">Option</button></div>')`);
      const hover = async (selector: string) => {
        const { x, y }: any = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await until(`document.querySelector(${JSON.stringify(selector)}).matches(':hover')`, `${selector} is hovered`);
      };
      const leave = async (selector: string) => {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
        await until(`!document.querySelector(${JSON.stringify(selector)}).matches(':hover')`, `${selector} is no longer hovered`);
      };
      const ring = (selector: string) => evaluate(`(() => { const s = getComputedStyle(document.querySelector(${JSON.stringify(selector)})); return [s.outlineStyle, s.borderTopColor, s.boxShadow !== 'none'].join(' '); })()`);
      const accent: string = await evaluate(`(() => { const p = document.createElement('i'); p.style.color = 'var(--accent)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })()`);
      const field = '#detail input:is([type="text"], :not([type]))';
      // A fresh panel redraws the project once its plugin scan ends and the page re-reads the project. A field focused
      // before that redraw can lose focus to it, so the focus waits until the scan is over and the page has gone quiet.
      for (let quiet = 0, seen = -1, i = 0; quiet < 20; i++) {
        assert.ok(i < 400, 'the panel finished its startup reads');
        const count: number = await evaluate(`performance.getEntriesByType('resource').filter(r => new RegExp('/api/(projects|plugins)(?!/discovery)').test(r.name)).length`);
        quiet = server.panel.pluginDiscoveryRunning() || count !== seen ? 0 : quiet + 1; seen = count;
        await sleep(50);
      }
      await evaluate(`document.querySelector(${JSON.stringify(field)}).focus()`);
      await hover(field);
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(field)}).matches(':hover:focus')`), true, 'the field is focused and hovered');
      assert.equal(await ring(field), `none ${accent} true`, 'a focused, hovered field shows only its selection ring');
      await hover('#ring-dropdown .dropdown-btn');
      assert.equal(await ring('#ring-dropdown .dropdown-btn'), `none ${accent} true`, 'an open, hovered dropdown shows only its selection ring');
      // The chosen platform answers hover with a lighter fill, as the selected app in the list does.
      const chosen = '#detail .ds-segmented > button[aria-pressed="true"]';
      // Buttons ease background-color over .12s, and Chrome reports a fill read mid-transition as an oklab blend of its
      // two ends, so a fill counts only once the element has no background-color transition left.
      const fill = async (selector: string) => {
        const settled = `(e => e.getAnimations().some(a => a.transitionProperty === 'background-color') ? null : getComputedStyle(e).backgroundColor)(document.querySelector(${JSON.stringify(selector)}))`;
        for (let i = 0; i < 100; i++) { const value = await evaluate(settled); if (value !== null) return value; await sleep(50); }
        assert.fail(`${selector} did not finish its fill transition`);
      };
      await until(`!!document.querySelector(${JSON.stringify(chosen)})`, 'a platform is chosen');
      await leave(chosen);
      const resting = await fill(chosen);
      await hover(chosen);
      assert.notEqual(await fill(chosen), resting, 'a hovered chosen platform changes its fill');
      const project = '#projects .proj.selected';
      await leave(chosen);
      await hover(project);
      assert.equal(await fill(chosen), resting);
      const selectedHover = await fill(project);
      await hover(chosen);
      assert.equal(await fill(chosen), selectedHover, 'it takes the hover fill of the selected app');
      // A pill dropdown showing its choice (Embedded) takes the same hover fill.
      const embedded = '#detail .ds-select-pill > #act-embed[data-has-choice]';
      await until(`!!document.querySelector(${JSON.stringify(embedded)})`, 'Embedded is shown as the package mode');
      await hover(embedded);
      assert.equal(await fill(embedded), selectedHover, 'a hovered Embedded dropdown takes the hover fill of the selected app');
      // So does a checked toggle pill (Dev server on Run).
      await leave(embedded);
      await evaluate(`document.querySelector('[data-surface="display"]').click()`);
      await until(`!!document.querySelector('#act-dev:not(:disabled)')`, 'Run shows Dev server');
      await evaluate(`(() => { const dev = document.querySelector('#act-dev'); if (!dev.checked) dev.click(); })()`);
      const devServer = '#detail label:has(> #act-dev:checked:not(:disabled))';
      await until(`!!document.querySelector(${JSON.stringify(devServer)})`, 'Dev server is shown checked');
      await hover(devServer);
      assert.equal(await fill(devServer), selectedHover, 'a hovered checked Dev server takes the hover fill of the selected app');
    });
  } finally { await server.close(); }
});
