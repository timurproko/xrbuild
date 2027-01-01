import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import type http from 'node:http';
import { test } from 'node:test';
import { defaultIcon } from '@xr-build/app-icon';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Slower than any wait the checks allow: an icon that has to come from the panel is not on screen in the list's first frame.
const ICON_ANSWER_MS = 4000;

// Runs in every document before its own scripts: when the app list first has rows, reads each row's icon in the
// animation frame that first paints them. An icon complete by then is drawn in that frame.
const FIRST_FRAME = `(() => {
  const seen = window.__iconFrames = [];
  let drawn = '';
  const read = () => [...document.querySelectorAll('#projects .proj')].map(card => {
    const img = card.querySelector('img');
    return { id: card.dataset.id, shown: img.complete && img.naturalWidth > 0 && !img.classList.contains('icon-loading'),
      fallback: (img.getAttribute('src') ?? '').endsWith('/shared/app-icon-fallback.svg'), src: img.getAttribute('src') };
  });
  new MutationObserver(() => {
    const ids = [...document.querySelectorAll('#projects .proj')].map(card => card.dataset.id).join('|');
    if (!ids || ids === drawn) return;
    drawn = ids;
    requestAnimationFrame(() => { seen.push({ at: performance.now(), rows: read() }); globalThis.__rowsShown?.(ids); });
  }).observe(document, { childList: true, subtree: true });
})();`;

// The owner asked that app icons show at once when Apps opens from another section or from the shortcut. The panel answers
// every icon slowly here, so an icon in the list's first frame is the browser's own copy. With XRB_ICON_SHOTS naming a
// folder, the check saves a picture of each first frame there.
test('app icons are in the first frame of the list after another section and after the browser opens the panel again', { skip: !process.env.XRB_TEST_BROWSER, timeout: 2 * BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'app-icons-first-frame' });
  const core = path.join(workspace, 'core');
  const apps: Record<string, object> = {
    'Unsorted/painted': { name: 'Painted', kind: 'app', entry: 'dist', icon: 'icon.png' },
    'Unsorted/sphere': { name: 'Sphere', kind: 'app', entry: 'dist', iconColor: 'green' },
    'archive/kept': { name: 'Kept', kind: 'app', entry: 'dist' },
  };
  for (const [rel, manifest] of Object.entries(apps)) {
    const dir = path.join(workspace, 'projects', rel);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify(manifest));
  }
  await fs.writeFile(path.join(workspace, 'projects/Unsorted/painted/icon.png'), defaultIcon(64, 'amber', 'cube'));
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  // Every icon answer takes ICON_ANSWER_MS, as on a panel busy starting or answering a page's first reads.
  const requests: string[] = [], answered: string[] = [];
  const handlers = panel.server.listeners('request') as ((req: http.IncomingMessage, res: http.ServerResponse) => void)[];
  panel.server.removeAllListeners('request');
  panel.server.on('request', (req, res) => {
    if (/\/icon\?/.test(req.url ?? '')) {
      requests.push(req.url!); res.once('finish', () => answered.push(req.url!));
      setTimeout(() => handlers.forEach(h => h(req, res)), ICON_ANSWER_MS); return;
    }
    handlers.forEach(h => h(req, res));
  });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const profile = await temporaryDirectory(t, { prefix: 'app-icons-profile' });
  const shots = process.env.XRB_ICON_SHOTS;

  const firstFrame = async (session: Parameters<Parameters<typeof withBrowser>[0]>[0], url: string, shot: string) => {
    const { send, on, evaluate, navigate } = session;
    await send('Runtime.enable');
    await send('Runtime.addBinding', { name: '__rowsShown' });
    let picture: Promise<any> | undefined;
    const stop = on<{ name: string }>('Runtime.bindingCalled', ({ name }) => {
      if (name === '__rowsShown' && !picture && shots) picture = send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 760, height: 520, scale: 1 } });
    });
    await navigate(url, `window.__iconFrames?.length > 0`);
    stop();
    if (picture) await fs.writeFile(path.join(shots!, `${shot}.png`), Buffer.from((await picture).data, 'base64'));
    return (await evaluate('window.__iconFrames'))[0].rows as { id: string; shown: boolean; fallback: boolean; src: string }[];
  };
  // Both cases run whatever the first shows, so one run names every case that fails.
  const failures: string[] = [];
  const expect = (ok: boolean, message: string) => { if (!ok) failures.push(message); };
  const allShown = (rows: { id: string; shown: boolean; fallback: boolean }[], what: string) => {
    expect(rows.map(row => row.id).sort().join() === 'painted,sphere', `${what}: the Active list shows both apps (${rows.map(row => row.id)})`);
    for (const row of rows) expect(row.shown && !row.fallback, `${what}: ${row.id}'s icon is in the list's first frame (${JSON.stringify(row)})`);
  };

  await withBrowser(async session => {
    const { send, evaluate, navigate } = session;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: FIRST_FRAME });
    // The first visit in this browser shows the list without waiting for the icons, each with the soft placeholder until
    // its icon arrives: never an image with no address, which draws the browser's empty-image outline.
    for (const row of await firstFrame(session, `http://127.0.0.1:${port}/`, 'first-visit'))
      expect(!!row.src && !row.fallback && !row.shown, `First visit: ${row.id} shows the placeholder (${JSON.stringify(row)})`);
    expect(await evaluate(`!document.body.hasAttribute('data-page-shell-pending') && [...document.querySelectorAll('#projects .proj img')].every(img => img.classList.contains('icon-loading'))`),
      'First visit: the page is shown while the icons are still on their way');
    // Every icon, the archived app's too, has arrived before the page is left.
    for (let i = 0; answered.length < 3; i++) { assert.ok(i < 300, `icons answered: ${answered}`); await sleep(50); }
    await evaluate(`new Promise(resolve => { const done = () => [...document.querySelectorAll('#projects .proj img')].every(img => img.complete && img.naturalWidth > 0 && !img.classList.contains('icon-loading')); const tick = () => done() ? resolve(true) : setTimeout(tick, 50); tick(); })`);
    await navigate(`http://127.0.0.1:${port}/settings/`, `!!document.xrbStatusBar && document.body.hasAttribute('data-panel-loaded')`);
    const before = requests.length;
    const rows = await firstFrame(session, `http://127.0.0.1:${port}/`, 'section-switch');
    allShown(rows, 'Back from Settings');
    expect(requests.length === before, `Back from Settings: no icon is asked of the panel again (${requests.slice(before)})`);
    // Archive draws its icons at once too.
    await evaluate(`document.querySelector('[data-view="archive"]').click()`);
    const archive = await evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve([...document.querySelectorAll('#projects .proj')].map(card => { const img = card.querySelector('img'); return { id: card.dataset.id, shown: img.complete && img.naturalWidth > 0 && !img.classList.contains('icon-loading') }; }))))`);
    expect(JSON.stringify(archive) === JSON.stringify([{ id: 'archive/kept', shown: true }]), `Archive shows its icon in its first frame (${JSON.stringify(archive)})`);
    await evaluate(`document.querySelector('[data-view="projects"]').click()`);
    await sleep(300);
  }, { profile });

  // The browser opened again on the panel, as the shortcut does.
  await withBrowser(async session => {
    await session.send('Page.addScriptToEvaluateOnNewDocument', { source: FIRST_FRAME });
    const before = requests.length;
    const rows = await firstFrame(session, `http://127.0.0.1:${port}/`, 'shortcut-start');
    allShown(rows, 'Opened again');
    expect(requests.length === before, `Opened again: no icon is asked of the panel (${requests.slice(before)})`);
  }, { profile });
  assert.deepEqual(failures, []);
});
