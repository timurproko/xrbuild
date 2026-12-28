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
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      document.addEventListener('run-settings-shown', event => {
        if (event.detail.id === 'viewer') window.viewerRunSettingsShown = true;
      });
      const request = window.fetch;
      window.fetch = async (url, options) => {
        const response = await request(url, options);
        if (url === '/api/projects/viewer/portable-run' && options?.method === 'PUT') {
          window.projectionSaveStatus = response.status;
        }
        return response;
      };
    ` });
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    await navigate(server.url, `!!document.querySelector('[data-console-item="jobs"]') && !!document.xrbConsole`);
    // Both indicators shown as they are while a job runs and an unseen error waits. The Jobs count is only rendered
    // while a job is active, so a fixture job drives it through the console view.
    const setFixtureJobs = (n: number) => evaluate(`(()=>{const v=document.xrbConsole;v.jobs.clear();for(let i=0;i<${n};i++)v.jobs.set(i+100,{id:i+100,state:'running',kind:'fixture',title:'Fixture job'});v.jobsChanged()})()`);
    await setFixtureJobs(1);
    await until(`document.querySelector('[data-console-item="jobs"] .ds-console-count')?.textContent === '1'`, 'the Jobs count shows one active job');
    await evaluate(`document.querySelector('[data-console-item="log"] .ds-console-alert').hidden=false`);
    const look = await evaluate(`(()=>{
      const c=document.querySelector('[data-console-item="jobs"] .ds-console-count'),d=document.querySelector('[data-console-item="log"] .ds-console-alert'),s=getComputedStyle(c);
      const label=item=>{const r=document.createRange();r.selectNodeContents(document.querySelector('[data-console-item="'+item+'"] span'));return r.getBoundingClientRect()};
      const cr=c.getBoundingClientRect(),dr=d.getBoundingClientRect(),jl=label('jobs'),ll=label('log');
      return {background:s.backgroundColor,radius:s.borderRadius,color:s.color,accent:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
        type:[c,c.previousElementSibling].map(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).lineHeight,Number(getComputedStyle(e).fontWeight)]),
        countMid:(cr.top+cr.bottom)/2-(jl.top+jl.bottom)/2,centers:(cr.top+cr.bottom)/2-(dr.top+dr.bottom)/2,dotMid:(dr.top+dr.bottom)/2-(ll.top+ll.height*0.58)};
    })()`) as Record<string, string | number>;
    assert.equal(look.background, 'rgba(0, 0, 0, 0)', 'no filled badge behind the number');
    assert.equal(look.radius, '0px', 'no pill or circle');
    assert.notEqual(look.color, 'rgb(255, 255, 255)');
    // The approved status bar sets the count a little smaller than its label and bold, centred on the label and on the same
    // optical centre as the Logs dot (status-bar-browser covers its exact size and spacing).
    const [countType, labelType] = look.type as unknown as [string, string, number][];
    assert.ok(parseFloat(countType[0]) < parseFloat(labelType[0]) && parseFloat(labelType[0]) - parseFloat(countType[0]) <= 2, `the number is a little smaller than its label (${countType[0]} vs ${labelType[0]})`);
    assert.equal(countType[2], 700, 'the number is bold');
    assert.ok(Math.abs(Number(look.centers)) <= 0.55, `the number and the dot share an optical centre (${look.centers})`);
    assert.ok(Math.abs(Number(look.countMid)) <= 1.5, `the number sits on its label's middle (${look.countMid})`);
    assert.ok(Math.abs(Number(look.dotMid)) <= 1.5, `the dot sits on the middle of its label's x-height (${look.dotMid})`);
    await setFixtureJobs(0);
    await until(`!document.querySelector('[data-console-item="jobs"] .ds-console-count')`, 'the fixture job is cleared');

    const camera = `document.querySelector('input[data-run-param="flat"]')`;
    const viewer = `document.querySelector('nav button.proj[data-id="viewer"]')`;
    const openViewer = async () => {
      await until(`!!${viewer}`, 'Viewer is listed');
      await evaluate(`${viewer}.click()`);
      // The switch can show defaults before the selected project's Run settings are applied, even after panel startup.
      await until(`document.body.hasAttribute('data-panel-loaded') && window.viewerRunSettingsShown && ${camera}?.disabled === false`,
        'Viewer Run settings are shown and the camera switch is enabled');
    };
    const waitForProjectionSave = async () => {
      await until(`window.projectionSaveStatus !== undefined`, 'the panel replies to the Camera Projection save');
      assert.equal(await evaluate('window.projectionSaveStatus'), 200, 'the panel saved Camera Projection');
    };
    const label = `document.getElementById(${camera}.getAttribute('aria-labelledby'))`;
    const mode = () => evaluate(`[${camera}.checked, ${camera}.getAttribute('aria-description'), ...[...${camera}.parentElement.querySelectorAll('.ds-switch-side')].map(e=>e.textContent)]`);

    await openViewer();
    assert.equal(await evaluate(`${label}.textContent`), 'Camera');
    await until(`(${label}.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true })),
      document.querySelector('.ds-tooltip')?.textContent === 'Camera projection is perspective when on and orthographic (flat) when off.')`, 'the label shows the projection tooltip');
    assert.equal(await evaluate(`!!${camera}.closest('.ds-switch-reversed')`), false, 'not mirrored');
    assert.deepEqual(await mode(), [true, 'Perspective', 'Perspective']);
    await evaluate(`${camera}.click()`);
    assert.deepEqual(await mode(), [false, 'Orthographic', 'Orthographic'], 'switch and mode change together');
    await waitForProjectionSave();

    await navigate(server.url, `!!document.querySelector('[data-console-item="jobs"]')`);
    await openViewer();
    assert.deepEqual(await mode(), [false, 'Orthographic', 'Orthographic'], 'off and its mode survive reload');
    await evaluate(`${camera}.click()`);
    assert.deepEqual(await mode(), [true, 'Perspective', 'Perspective']);
    await waitForProjectionSave();
  });
});
