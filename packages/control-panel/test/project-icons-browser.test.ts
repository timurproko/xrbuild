import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import type http from 'node:http';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// App list icons are fetched once and kept across list redraws: switching between ACTIVE and ARCHIVE never fetches an
// icon again or blanks a card. A slow icon shows a soft placeholder of the same size until it arrives; a failing one
// shows the plain default sphere, never the browser's broken-image box.
test('app list icons survive tab switches, with a placeholder while loading and the default for a failing one', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const workspace = await fs.mkdtemp(path.join(REPO, '.artifacts/project-icons-'));
  const core = path.join(workspace, 'core');
  for (const rel of ['Unsorted/one', 'Unsorted/two', 'archive/slow', 'archive/broken', 'archive/plain']) {
    const dir = path.join(workspace, 'projects', rel);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: path.basename(rel), kind: 'app', entry: 'dist' }));
  }
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  // Icon requests are counted per address; the slow app's icon takes 1.5 s, the broken app's fails.
  const requests = new Map<string, number>();
  const handlers = panel.server.listeners('request') as ((req: http.IncomingMessage, res: http.ServerResponse) => void)[];
  panel.server.removeAllListeners('request');
  panel.server.on('request', (req, res) => {
    const url = req.url ?? '';
    if (/\/icon\?/.test(url)) {
      requests.set(url, (requests.get(url) ?? 0) + 1);
      if (url.includes('/broken/')) { res.writeHead(500, { 'content-type': 'text/plain' }); res.end('no icon'); return; }
      if (url.includes('/slow/')) { setTimeout(() => handlers.forEach(h => h(req, res)), 1500); return; }
    }
    handlers.forEach(h => h(req, res));
  });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const cards = () => evaluate(`[...document.querySelectorAll('#projects .proj')].map(card => { const img = card.querySelector('img'), box = img.getBoundingClientRect();
      return { id: card.dataset.id, state: img.classList.contains('icon-loading') ? 'loading' : img.complete && img.naturalWidth === 0 ? 'BROKEN' : img.complete ? (img.src.endsWith('/app-icon-fallback.svg') ? 'default' : 'icon') : 'pending',
        width: Math.round(box.width), height: Math.round(box.height), placeholder: getComputedStyle(img).backgroundColor }; })`) as Promise<any[]>;
    const tab = async (view: string) => {
      await evaluate(`document.querySelector('[data-view="${view}"]').click()`);
      await until(`document.querySelector('[data-view="${view}"]')?.getAttribute('aria-selected') === 'true'`, `${view} is shown`);
    };
    await navigate(panel.url, `document.querySelectorAll('#projects .proj').length === 2`);
    await sleep(300);

    // Straight away on ARCHIVE: the slow icon is a same-size placeholder, the failing one the default sphere.
    await tab('archive');
    await until(`document.querySelectorAll('#projects .proj').length === 3`);
    const early = await cards();
    const slow = early.find(c => c.id === 'archive/slow'), broken = early.find(c => c.id === 'archive/broken');
    assert.equal(slow.state, 'loading', 'the slow icon shows its placeholder');
    assert.deepEqual([slow.width, slow.height], [40, 40], 'the placeholder is the icon size: no layout shift');
    assert.notEqual(slow.placeholder, 'rgba(0, 0, 0, 0)', 'the placeholder is a soft shape, not empty space');
    await until(`(() => { const img = document.querySelector('[data-id="archive/broken"] img'); return img.complete && img.src.endsWith('/app-icon-fallback.svg'); })()`, 'the failing icon falls back to the default sphere');
    assert.ok(early.every(c => c.state !== 'BROKEN'), 'no broken-image box');

    // Back and forth several times: every card keeps its icon and nothing is fetched again.
    await until(`!document.querySelector('[data-id="archive/slow"] img').classList.contains('icon-loading')`, 'the slow icon arrives');
    const before = new Map(requests);
    for (const view of ['projects', 'archive', 'projects', 'archive']) {
      await tab(view);
      const now = await cards();
      assert.ok(now.length > 0);
      for (const c of now) {
        assert.ok(c.state === 'icon' || c.state === 'default', `${c.id} shows its icon at once after switching to ${view} (${c.state})`);
        assert.deepEqual([c.width, c.height], [40, 40]);
      }
    }
    assert.deepEqual([...requests], [...before], 'no icon is fetched again on a tab switch');
    for (const [url, count] of requests) if (!url.includes('/broken/')) assert.equal(count, 1, `${url} was fetched once`);
  });
});
