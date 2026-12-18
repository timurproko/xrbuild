import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('item 24: the Jobs count is a small blue number matching the Logs dot, and Camera Projection shows its current mode', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'status-marks' });
  const project = path.join(workspace, 'projects/Apps/viewer');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Viewer', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Viewer</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    await navigate(server.url, `!!document.querySelector('[data-console-item="jobs"]')`);
    // Both indicators shown as they are while a job runs and an unseen error waits.
    await evaluate(`(()=>{const c=document.querySelector('[data-console-item="jobs"] .xrb-console-count');c.textContent='1';c.hidden=false;document.querySelector('[data-console-item="log"] .xrb-console-alert').hidden=false})()`);
    const look = await evaluate(`(()=>{
      const c=document.querySelector('[data-console-item="jobs"] .xrb-console-count'),d=document.querySelector('[data-console-item="log"] .xrb-console-alert'),s=getComputedStyle(c);
      const label=item=>{const r=document.createRange();r.selectNodeContents(document.querySelector('[data-console-item="'+item+'"] span'));return r.getBoundingClientRect()};
      const cr=c.getBoundingClientRect(),dr=d.getBoundingClientRect(),jl=label('jobs'),ll=label('log');
      return {background:s.backgroundColor,radius:s.borderRadius,color:s.color,accent:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
        height:cr.height,dot:dr.height,countMid:(cr.top+cr.bottom)/2-(jl.top+jl.height*0.58),dotMid:(dr.top+dr.bottom)/2-(ll.top+ll.height*0.58)};
    })()`) as Record<string, string | number>;
    assert.equal(look.background, 'rgba(0, 0, 0, 0)', 'no filled badge behind the number');
    assert.equal(look.radius, '0px', 'no pill or circle');
    assert.notEqual(look.color, 'rgb(255, 255, 255)');
    assert.ok(Number(look.height) <= Number(look.dot) + 4, `the number is about the dot's size (${look.height} vs ${look.dot})`);
    assert.ok(Math.abs(Number(look.countMid)) <= 1.5 && Math.abs(Number(look.dotMid)) <= 1.5, `both sit on the middle of their label's x-height (${look.countMid}, ${look.dotMid})`);

    // Camera Projection: one trailing mode, on for perspective, off for orthographic.
    await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Viewer').click()`);
    await until(`!!document.querySelector('input[data-run-param="flat"]')`, 'the camera switch renders');
    const camera = `document.querySelector('input[data-run-param="flat"]')`;
    const label = `document.getElementById(${camera}.getAttribute('aria-labelledby'))`;
    assert.equal(await evaluate(`${label}.textContent`), 'Camera Projection');
    const mode = () => evaluate(`[${camera}.checked, ${camera}.getAttribute('aria-description'), ...[...${camera}.parentElement.querySelectorAll('.xrb-switch-side')].map(e=>e.textContent)]`);
    // Loading the selected project's settings can replace the label before the hover delay expires.
    await until(`(${label}.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true })),
      document.querySelector('.xrb-tooltip')?.textContent === 'Camera projection is perspective when on and orthographic (flat) when off.')`, 'the label shows the projection tooltip');
    assert.equal(await evaluate(`!!${camera}.closest('.xrb-switch-reversed')`), false, 'not mirrored');
    assert.deepEqual(await mode(), [true, 'Perspective', 'Perspective']);
    await evaluate(`${camera}.click()`);
    assert.deepEqual(await mode(), [false, 'Orthographic', 'Orthographic'], 'switch and mode change together');
    await sleep(600);
    await navigate(server.url, `!!document.querySelector('[data-console-item="jobs"]')`);
    await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Viewer').click()`);
    await until(`!!document.querySelector('input[data-run-param="flat"]')`, 'the camera switch renders again');
    await until(`!${camera}.checked`, 'the saved projection loads');
    assert.deepEqual(await mode(), [false, 'Orthographic', 'Orthographic'], 'off and its mode survive reload');
    await evaluate(`${camera}.click()`);
    assert.deepEqual(await mode(), [true, 'Perspective', 'Perspective']);
  });
});
