// The owner asked that a disabled Play in the header be the same grey as the disabled Pause beside it, with no hover,
// press or pointer-cursor change, keep its tooltip with the reason, and stay blue while it is enabled.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

const PLAY = `document.querySelector('#run-dock .ds-run-button:not(.ds-run-pause)')`;
const PAUSE = `document.querySelector('#run-dock .ds-run-pause')`;

test('a disabled header Play is grey like Pause and answers no hover or press, and an enabled one stays blue', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'run-button-disabled' });
  const project = path.join(workspace, 'projects/Apps/idle');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Idle', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Idle</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
      // Buttons ease their fill on hover, so a look is read once the button's transitions have ended.
      const look = async (selector: string) => {
        await until(`${selector}.getAnimations().length === 0`);
        return evaluate(`(() => { const s = getComputedStyle(${selector}); return { color: s.color, background: s.backgroundColor, opacity: s.opacity, cursor: s.cursor }; })()`) as Promise<Record<string, string>>;
      };
      const mouse = async (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', selector?: string) => {
        const { x, y } = selector ? await evaluate(`(() => { const r = ${selector}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number } : { x: 2, y: 400 };
        await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
      };
      const blue = `(() => { const probe = document.createElement('span'); probe.style.color = 'var(--ds-interactive)'; document.body.append(probe);
        const color = getComputedStyle(probe).color; probe.remove(); return color; })()`;
      await navigate(server.url, `!!${PLAY} && !${PLAY}.disabled && ${PAUSE}?.disabled === true`);
      assert.equal((await look(PLAY)).color, await evaluate(blue), 'an enabled Play is blue');

      // While the panel reloads, Play waits: aria-disabled, so hovering still shows why.
      await evaluate(`import('/features/shell/panel-away.js').then(m => m.beginAway(document))`);
      await until(`${PLAY}.getAttribute('aria-disabled') === 'true'`);
      assert.equal(await evaluate(`${PLAY}.getAttribute('data-tooltip')`), 'Waiting for the panel to reload');
      await mouse('mouseMoved');
      const pause = await look(PAUSE), resting = await look(PLAY);
      assert.deepEqual([resting.color, resting.opacity, resting.cursor], [pause.color, pause.opacity, 'default'], 'a waiting Play is the grey of the disabled Pause');
      await mouse('mouseMoved', PLAY);
      await until(`${PLAY}.matches(':hover')`);
      assert.deepEqual(await look(PLAY), resting, 'hovering a waiting Play changes nothing');
      await mouse('mousePressed', PLAY);
      await until(`${PLAY}.matches(':active')`);
      assert.deepEqual(await look(PLAY), resting, 'pressing a waiting Play changes nothing');
      await mouse('mouseMoved'); await mouse('mouseReleased');

      await evaluate(`import('/features/shell/panel-away.js').then(m => m.endAway(document))`);
      await until(`!${PLAY}.hasAttribute('aria-disabled')`);
      assert.equal((await look(PLAY)).color, await evaluate(blue), 'Play is blue again once it can act');
    });
  } finally { await server.close(); }
});
