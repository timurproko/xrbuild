import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { BROWSER_GPU_EXIT, HARMLESS_BROWSER_LINES } from './chromium-log-lines.fixture.ts';
import { withBrowser, sleep, EVENTS_OPEN } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function fixture(t: TestContext, realRepo = false) {
  const root = await temporaryDirectory(t, { prefix: 'console' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo: realRepo ? REPO : repo, workspace, port });
  if (realRepo) panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  return panel;
}
const ready = `['jobs','log','debug'].every(id=>document.querySelector('.ds-status-bar [data-console-item="'+id+'"]')) && !!document.xrbConsole`;
const items = `[...document.querySelectorAll('.ds-status-bar > button, .ds-status-bar [role=tablist] > [role=tab]')].map(b=>b.dataset.statusMenu??b.dataset.statusItem??b.dataset.consoleItem)`;

test('Jobs put Cancel before the status tag and keep all five states on two lines', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const panel = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/calibration/', panel.url).href, ready);
    await evaluate(`(() => {
      const c=document.xrbConsole, start=Date.now()-4000;
      window.sampleJob = (state, id, fields={}) => {
        c.jobs.set(id,{id,state,kind:'host-rebuild',title:'Rebuild: Sample',cancellable:true,queuedMs:start-1000,startedMs:start,
          endedMs:['queued','running'].includes(state)?null:start+2000,lines:['Some output'], ...fields}); c.jobsChanged();
      };
      sampleJob('queued',105,{waitingFor:'Build: Other'}); sampleJob('running',104); sampleJob('done',103);
      sampleJob('cancelled',102,{error:'Rebuild cancelled',lines:['CANCELLED: Rebuild cancelled']});
      sampleJob('failed',101,{error:'A required component is missing',lines:['FAILED: A required component is missing']});
      document.querySelector('[data-console-item=jobs]').click();
      document.documentElement.style.setProperty('--ds-console-h','510px');
    })()`);
    for (let i=0; i<60 && await evaluate(`document.querySelectorAll('#jobs [data-job]').length`) < 5; i++) await sleep(20);
    const row = (id: number) => `document.querySelector('[data-job="${id}"]').closest('.item')`;
    const metrics = [];
    for (const [id, state] of [[105, 'queued'], [104, 'running'], [103, 'done'], [102, 'cancelled'], [101, 'failed']] as const) {
      const info = await evaluate(`(()=>{
        const row=${row(id)}, box=row.getBoundingClientRect(), badge=row.querySelector('.state'), stripe=row.querySelector('.stripe').getBoundingClientRect();
        const b=badge.getBoundingClientRect(), style=getComputedStyle(badge), cancel=row.querySelector('[data-job-cancel]');
        const rect=s=>row.querySelector(s).getBoundingClientRect(), time=rect('.job-time');
        const detail=row.querySelector('.job-error'), text=detail && getComputedStyle(detail);
        const reason=detail?.getBoundingClientRect(), title=row.querySelector('.job-title')?.getBoundingClientRect();
        return {height:box.height, tagInset:box.right-b.right, hasCancel:!!cancel, top:b.top-box.top,
          titleY:rect('.title').top-box.top, outputY:rect('summary').top-box.top, timeY:time.top-box.top, timeEdge:box.right-time.right,
          stripe:[stripe.top-box.top, box.bottom-stripe.bottom], tag:[b.height,style.fontSize,style.fontWeight,style.padding],
          label:badge.textContent, detail:detail?.textContent??null, detailColor:text?.color,
          detailStyle:text && {font:text.fontFamily, size:text.fontSize, weight:text.fontWeight, lineHeight:text.lineHeight,
            align:getComputedStyle(row.querySelector('.title')).alignItems, gap:reason.left-title.right, offset:reason.top-title.top,
            whiteSpace:text.whiteSpace, overflow:text.textOverflow},
          contrasting:style.backgroundColor!==getComputedStyle(row).backgroundColor, clip:{x:box.x-2,y:box.y-1,width:box.width+4,height:box.height+2,scale:1}};
      })()`);
      metrics.push(info);
      if (process.env.XRB_JOB_ROW_PROOF && process.env.XRB_TEST_ROOT) {
        const { data } = await send('Page.captureScreenshot', { format: 'png', clip: info.clip });
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_JOB_ROW_PROOF}-${state}.png`), Buffer.from(data, 'base64'));
      }
    }
    const [queued, , done, cancelled, failed] = metrics;
    t.diagnostic(JSON.stringify(metrics.map(({ clip: _clip, ...info }) => info)));
    assert.deepEqual(metrics.map(info=>info.label), ['Queued', 'Running', 'Done', 'Cancelled', 'Failed']);
    assert.deepEqual(metrics.map(info=>info.tag), Array(5).fill(done.tag));
    assert.deepEqual(metrics.map(info=>[info.top, info.stripe, info.contrasting]), Array(5).fill([done.top, [0, 0], true]));
    assert.deepEqual(metrics.map(info=>info.hasCancel), [true, true, false, false, false]);
    assert.deepEqual(metrics.map(info=>info.tagInset), Array(5).fill(12), 'every status tag ends at the row\'s right edge, with or without Cancel');
    assert.equal(cancelled.titleY, done.titleY);
    for (const info of metrics) {
      assert.deepEqual([info.height, info.outputY, info.timeY, info.timeEdge],
        [done.height, done.outputY, done.outputY, done.tagInset], info.label);
    }
    assert.equal(cancelled.detail, null);
    assert.match(queued.detail, /waiting for “Build: Other”/);
    assert.equal(failed.detail, 'A required component is missing');
    // Rows sit at fractional heights, so the reasons' vertical offset from their titles may round 1 px apart.
    const { offset: queuedOffset, ...queuedStyle } = queued.detailStyle, { offset: failedOffset, ...failedStyle } = failed.detailStyle;
    assert.deepEqual(queuedStyle, failedStyle, 'waiting and failure reasons share typography and placement');
    assert.ok(Math.abs(queuedOffset - failedOffset) <= 1, `waiting and failure reasons sit at the same offset from their titles (${queuedOffset} vs ${failedOffset})`);
    assert.notEqual(queued.detailColor, failed.detailColor);
    assert.equal(queued.detailStyle.align, 'baseline');
    assert.equal(queued.detailStyle.whiteSpace, 'nowrap');
    assert.equal(queued.detailStyle.overflow, 'ellipsis');
    for (const width of [900, 400]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const gaps = await evaluate(`[...document.querySelectorAll('#jobs [data-job-cancel]')].map(button=>{
        const row=button.closest('.item'), box=row.getBoundingClientRect(), tag=row.querySelector('.state').getBoundingClientRect();
        const square=button.getBoundingClientRect();
        return [tag.left-square.right, box.right-tag.right, box.right-row.querySelector('.job-time').getBoundingClientRect().right, box.height];
      })`);
      assert.equal(gaps.length, 2);
      for (const [gap, tagInset, timeInset, height] of gaps) {
        assert.ok(gap > 0, `${width}px: Cancel ends ${gap}px before the status tag`);
        assert.deepEqual([tagInset, timeInset, height], [12, 12, done.height]);
      }
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });
    // When a job ends its Cancel goes, and its status tag and time keep their right edges.
    const edges = () => evaluate(`(()=>{const row=${row(104)}, box=row.getBoundingClientRect(), edge=s=>box.right-row.querySelector(s).getBoundingClientRect().right;
      return {label:row.querySelector('.state').textContent, tag:edge('.state'), time:edge('.job-time'), cancel:!!row.querySelector('[data-job-cancel]')};})()`);
    const running = await edges();
    await evaluate(`sampleJob('done',104)`);
    for (let i=0; i<30 && (await edges()).label !== 'Done'; i++) await sleep(20);
    assert.deepEqual([running, await edges()], [{ label: 'Running', tag: 12, time: 12, cancel: true }, { label: 'Done', tag: 12, time: 12, cancel: false }]);
    await evaluate(`document.querySelector('[data-job="102"] summary').click()`);
    for (let i=0; i<30 && !await evaluate(`${row(102)}.querySelector('pre').textContent.includes('CANCELLED: Rebuild cancelled')`); i++) await sleep(20);
    assert.match(await evaluate(`${row(102)}.querySelector('pre').textContent`), /CANCELLED: Rebuild cancelled/);
    await evaluate(`sampleJob('failed',101,{error:'Rebuild failed.',lines:['FAILED: Rebuild failed.']});sampleJob('queued',105);`);
    for (let i=0; i<30 && await evaluate(`!!${row(101)}.querySelector('.job-error') || !!${row(105)}.querySelector('.job-error')`); i++) await sleep(20);
    assert.equal(await evaluate(`!!${row(101)}.querySelector('.job-error') || !!${row(105)}.querySelector('.job-error')`), false);
  });
});

test('the console opens from the status bar on every page, resizes, closes with Esc and remembers its tab, height and order', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const panel = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const page of ['/', '/hands/', '/plugins/', '/calibration/']) {
      await navigate(new URL(page, panel.url).href, ready, { loading: true });
      assert.deepEqual(await evaluate(items), ['more', 'jobs', 'log', 'debug', 'update'], `${page}: console left after More, maintenance right`);
      assert.ok(await evaluate(`(()=>{const box=s=>document.querySelector(s).getBoundingClientRect(),b=box('.ds-status-bar'),more=box('[data-status-menu="more"]'),jobs=box('[data-console-item="jobs"]'),debug=box('[data-console-item="debug"]');return jobs.left-more.right<12&&debug.right<b.left+b.width/2})()`), `${page}: console items sit on the left, right after More`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-console-item]')].map(b=>b.dataset.tooltip)`), ['Show jobs', 'Show logs', 'Show debug']);
      assert.equal(await evaluate(`document.querySelector('#ds-console').hidden`), true, `${page}: closed until asked`);
      await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
      assert.equal(await evaluate(`!document.querySelector('#ds-console').hidden && document.querySelector('#activity-log-tab').getAttribute('aria-selected')==='true' && !document.querySelector('#activity-log').hidden`), true, `${page}: Logs opens the drawer on Logs`);
      assert.equal(await evaluate(`document.querySelector('.ds-console-title').textContent`), 'Logs');
      assert.equal(await evaluate(`document.querySelector('#ds-console [role=tab], #ds-console [role=tablist], #ds-console .ds-tab-indicator')`), null);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [role=tablist][aria-label=Console] > [role=tab]')].map(t=>[t.dataset.consoleItem,t.tabIndex,t.ariaSelected,document.getElementById(t.getAttribute('aria-controls')).getAttribute('aria-labelledby')===t.id])`),
        [['jobs', -1, 'false', true], ['log', 0, 'true', true], ['debug', -1, 'false', true]]);
      const geometry = await evaluate(`(()=>{const d=document.querySelector('#ds-console').getBoundingClientRect(),b=document.querySelector('.ds-status-bar').getBoundingClientRect();return {left:d.left,right:innerWidth-d.right,gap:b.top-d.bottom}})()`);
      assert.deepEqual(geometry, { left: 0, right: 0, gap: 0 }, `${page}: full width, right above the status bar`);
      await evaluate(`document.querySelector('[data-console-item="jobs"]').click()`);
      assert.equal(await evaluate(`!document.querySelector('#ds-console').hidden && !document.querySelector('#activity-jobs').hidden`), true, 'another item switches the tab');
      await evaluate(`document.querySelector('[data-console-item="jobs"]').click()`);
      assert.equal(await evaluate(`document.querySelector('#ds-console').hidden`), true, 'the open tab\'s item closes the drawer');
      await evaluate(`document.querySelector('[data-console-item="debug"]').click()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await until(`document.querySelector('#ds-console').hidden`);
      await evaluate(`document.querySelector('[data-console-item="debug"]').click()`);
      assert.match(await evaluate(`document.querySelector('#run-debug-none').textContent`), /^(No debug yet\.|Debug is not available\.)$/, 'nothing runs (this fixture has no Debug module)');
      await evaluate(`document.querySelector('.ds-console-close').focus();document.querySelector('.ds-console-close').click()`);
      assert.equal(await evaluate(`document.querySelector('#ds-console').hidden`), true, 'the close button closes it');
      assert.equal(await evaluate(`document.activeElement.id`), 'activity-debug-tab');
      assert.equal(await evaluate(`document.querySelectorAll('.ds-status-bar [aria-selected=true]').length`), 0);
    }
    // Resize by dragging the top edge, within 160px and 70% of the window; the height is remembered.
    await navigate(panel.url, ready);
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    const drag = async (to: number) => {
      const from = await evaluate(`(()=>{const r=document.querySelector('.ds-console-resize').getBoundingClientRect();return {x:Math.round(r.left+200),y:Math.round(r.top+r.height/2)}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: to, button: 'left' });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: from.x, y: to, button: 'left', clickCount: 1 });
      return evaluate(`Math.round(document.querySelector('#ds-console').getBoundingClientRect().height)`);
    };
    assert.ok(Math.abs(await drag(900 - 30 - 400) - 400) <= 2, 'the drawer follows its top edge');
    assert.equal(await drag(0), Math.round(900 * 0.7), 'at most 70% of the window');
    assert.equal(await drag(890), 160, 'at least 160px');
    const kept = await drag(900 - 30 - 360);
    assert.ok(Math.abs(kept - 360) <= 2);
    assert.equal(await evaluate(`localStorage.getItem('panel.activityHeight')`), String(kept));
    await evaluate(`document.querySelector('#activity-debug-tab').click()`);
    await navigate(new URL('/plugins/', panel.url).href, ready);
    assert.equal(await evaluate(`!document.querySelector('#ds-console').hidden && document.querySelector('#activity-debug-tab').getAttribute('aria-selected')==='true'`), true, 'open state and tab survive navigation');
    assert.equal(await evaluate(`Math.round(document.querySelector('#ds-console').getBoundingClientRect().height)`), kept, 'the height survives navigation');
    // Empty states sit in the middle of the drawer body.
    assert.ok(await evaluate(`(()=>{const n=document.querySelector('#run-debug-none').getBoundingClientRect(),b=document.querySelector('.ds-console-body').getBoundingClientRect();return Math.abs((n.top+n.bottom)/2-(b.top+b.bottom)/2)<2&&Math.abs((n.left+n.right)/2-(b.left+b.right)/2)<2})()`), 'Debug\'s empty state is centred');
    await evaluate(`document.querySelector('#activity-jobs-tab').click()`);
    assert.equal(await evaluate(`document.querySelector('#jobs .empty-note').textContent`), 'No jobs yet.');
    assert.ok(await evaluate(`(()=>{const n=document.querySelector('#jobs .empty-note'),t=document.createRange();t.selectNodeContents(n);const r=t.getBoundingClientRect(),b=document.querySelector('.ds-console-body').getBoundingClientRect();return Math.abs((r.top+r.bottom)/2-(b.top+b.bottom)/2)<2&&Math.abs((r.left+r.right)/2-(b.left+b.right)/2)<2})()`), 'Jobs\' empty state is centred');
    // Empty states are plain centred text on the drawer surface: no border or fill.
    for (const [tab, note] of [['log', '#log-empty'], ['jobs', '#jobs .empty-note'], ['debug', '#run-debug-none']] as const) {
      await evaluate(`document.querySelector('#activity-${tab}-tab').click()`);
      assert.deepEqual(await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${note}'));return [s.borderTopStyle,s.backgroundColor,s.textAlign]})()`), ['none', 'rgba(0, 0, 0, 0)', 'center'], `${tab}: plain empty state`);
    }
    // The toolbar ends with Clear (an X, on Jobs and Logs) right before Hide (a chevron); all controls are 28px tall.
    for (const [tab, label] of [['jobs', 'Clear jobs'], ['log', 'Clear logs']] as const) {
      await evaluate(`document.querySelector('#activity-${tab}-tab').click()`);
      assert.deepEqual(await evaluate(`(()=>{const clear=document.querySelector('#activity-${tab}-actions:not([hidden]) .ds-console-clear'),hide=document.querySelector('.ds-console-close'),c=clear.getBoundingClientRect(),h=hide.getBoundingClientRect();
        return {label:clear.getAttribute('aria-label'),tip:clear.dataset.tooltip,icon:clear.classList.contains('ds-icon-button')&&!!clear.querySelector('svg'),before:c.right<=h.left+1&&h.left-c.right<12,heights:[c.height,h.height],hide:hide.dataset.tooltip}})()`),
        { label, tip: 'Clear', icon: true, before: true, heights: [28, 28], hide: 'Hide' }, tab);
    }
    await evaluate(`document.querySelector('#activity-debug-tab').click()`);
    assert.equal(await evaluate(`!!document.querySelector('.ds-tab-toolbar-end span:not([hidden]) .ds-console-clear')`), false, 'Debug has nothing to clear');

    // Reorder at the status bar without switching away from Debug.
    await evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('#activity-jobs-tab'),to=document.querySelector('#activity-debug-tab'),r=to.getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.right-2,clientY:r.top+4};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',at));to.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));})()`);
    assert.equal(await evaluate(`document.xrbConsole.open && document.querySelector('.ds-console-title').textContent`), 'Debug');
    await until(`${items}.join()==='more,log,debug,jobs,update'`);
    for (const page of ['/', '/hands/']) {
      await navigate(new URL(page, panel.url).href, ready, { loading: true });
      await until(`${items}.join()==='more,log,debug,jobs,update'`);
      assert.equal(await evaluate(`document.querySelector('.ds-status-bar [aria-selected=true]').dataset.tab`), 'debug', `${page}: saved selection survives reorder`);
    }

    // Install the status fixture before startup so an earlier live response cannot overwrite Update.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const original=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;return route==='/api/panel'?Promise.resolve(Response.json({outdated:false})):route==='/api/update/available'?Promise.resolve(Response.json({available:true,core:{available:true,branch:'main'}})):original(url,init)};
    }` });
    await navigate(new URL('/calibration/', panel.url).href, ready, { loading: true });
    await evaluate(`document.xrbStatusBar.refresh()`);
    await until(`document.querySelector('[data-status-item="update"]').dataset.needed==='true'`);
    const look = (selector: string) => evaluate(`(()=>{const s=getComputedStyle(document.querySelector('${selector}'));return s.backgroundColor+'|'+s.boxShadow})()`);
    const idle = await look('[data-status-item="update"]');
    const point = await evaluate(`(()=>{const r=document.querySelector('[data-status-item="update"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    const hovered = await look('[data-status-item="update"]');
    assert.notEqual(hovered, idle, 'a coloured item changes on hover');
    assert.doesNotMatch(hovered, /inset|px solid/, 'a soft fill in its own colour, never a ring');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-status-item="update"]')).outlineStyle`), 'none');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  });
});

test('every chip group filters the inverted way: none shows all, chips show only their items, OR within and AND across groups', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t);
  const done = panel.panel.jobs.start('web-build', null, 'Done job', async ctx => { ctx.line('ok'); });
  await panel.panel.jobs.wait(done);
  const failed = panel.panel.jobs.start('web-build', null, 'Failed job', async () => { throw new Error('broke'); });
  await panel.panel.jobs.wait(failed).catch(() => {});
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await navigate(panel.url, ready);
    for (let i = 0; i < 100 && !panel.hub.size; i++) await sleep(20);
    panel.hub.send('run-log', '0.001 [host] plain message');
    panel.hub.send('run-log', '0.002 [host] warning: careful');
    panel.hub.send('run-log', '0.003 [host] error: broke');
    panel.hub.send('run-log', '[panel] panel message');
    panel.panel.activity.append({ source: 'hands', level: 'warn', text: 'Hand warning' });
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    await until(`document.querySelectorAll('#run-log .entry').length>=7`);
    const shown = `[...document.querySelectorAll('#run-log .entry')].map(e=>e.querySelector('.msg').textContent.trim())`;
    const pressed = (group: string) => evaluate(`[...document.querySelectorAll('#ds-console ${group}[aria-pressed="true"]')].map(b=>b.dataset.level??b.dataset.source??b.dataset.state)`);
    const all = await evaluate(shown);
    for (const text of ['plain message', 'warning: careful', 'error: broke', 'panel message', 'Hand warning', 'Started: Done job', 'Failed: Failed job — broke']) assert.ok(all.includes(text), `none selected shows ${text}: ${JSON.stringify(all)}`);
    assert.deepEqual(await pressed('.log-filter'), [], 'no chip is pressed by default');
    const click = (selector: string) => evaluate(`document.querySelector('#ds-console ${selector}').click()`);
    assert.deepEqual(await evaluate(`(()=>{const gap=(a,b)=>Math.round(b.getBoundingClientRect().left-a.getBoundingClientRect().right);const src=[...document.querySelectorAll('#log-sources [data-source]')],lv=[...document.querySelectorAll('#ds-console [data-level]')];return {sources:src.map(b=>b.dataset.source),levels:lv.map(b=>b.dataset.level),sourcesFirst:src[0].getBoundingClientRect().left<lv[0].getBoundingClientRect().left,within:[gap(src[0],src[1]),gap(lv[0],lv[1]),gap(lv[1],lv[2])],between:gap(src[src.length-1],lv[0])}})()`), { sources: ['app', 'hands', 'jobs', 'panel'], levels: ['info', 'warn', 'err'], sourcesFirst: true, within: [6, 6, 6], between: 16 }, 'Sources first, then Messages, Warnings and Errors after a wider gap');
    const groupRect = `JSON.stringify(['#activity-log-filters'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [Math.round(r.left),Math.round(r.width)]}))`;
    const before = await evaluate(groupRect);
    await click('[data-level="err"]');
    assert.equal(await evaluate(groupRect), before, 'selecting a chip (and the counts changing) never moves the chip row');
    assert.deepEqual((await evaluate(shown)).sort(), ['Failed: Failed job — broke', 'error: broke'].sort(), 'one level chip: only it');
    await click('[data-level="warn"]');
    assert.deepEqual((await evaluate(shown)).sort(), ['Failed: Failed job — broke', 'Hand warning', 'error: broke', 'warning: careful'].sort(), 'two level chips: both');
    assert.deepEqual(await pressed('[data-level]'), ['warn', 'err']);
    await click('[data-source="hands"]');
    assert.deepEqual(await evaluate(shown), ['Hand warning'], 'AND across groups');
    await click('[data-source="jobs"]');
    assert.deepEqual((await evaluate(shown)).sort(), ['Failed: Failed job — broke', 'Hand warning'].sort(), 'OR within the source group');
    assert.equal(await evaluate(`document.querySelector('#ds-console [data-source="app"] .n').textContent`), '2', 'counts stay visible on unselected chips (App warnings and errors)');
    await click('[data-level="warn"]'); await click('[data-level="err"]');
    assert.deepEqual((await evaluate(shown)).sort(), ['Hand warning', 'Started: Done job', 'Finished: Done job', 'Started: Failed job', 'Failed: Failed job — broke'].sort(), 'deselecting the levels shows every level of the chosen sources');
    assert.deepEqual(JSON.parse(await evaluate(`localStorage.getItem('panel.logSources')`)).sort(), ['hands', 'jobs'], 'source selection is saved');
    assert.deepEqual(JSON.parse(await evaluate(`localStorage.getItem('panel.logLevels')`)), [], 'level selection is saved');
    // Job states.
    await evaluate(`document.querySelector('#activity-jobs-tab').click()`);
    const jobs = `[...document.querySelectorAll('#jobs .item .title')].map(e=>(e.querySelector('.job-title') ?? e).textContent)`;
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#activity-jobs-filters')).columnGap`), '6px');
    assert.deepEqual(await evaluate(jobs), ['Failed job', 'Done job'], 'no state chip: every job, newest first');
    const jobsRow = `JSON.stringify((r=>[Math.round(r.left),Math.round(r.width)])(document.querySelector('#activity-jobs-filters').getBoundingClientRect()))`;
    const jobsBefore = await evaluate(jobsRow);
    await click('[data-state="failed"]');
    assert.equal(await evaluate(jobsRow), jobsBefore, 'selecting a job state never moves the chip row');
    assert.deepEqual(await evaluate(jobs), ['Failed job']);
    await click('[data-state="done"]');
    assert.deepEqual(await evaluate(jobs), ['Failed job', 'Done job']);
    await click('[data-state="failed"]');
    assert.deepEqual(await evaluate(jobs), ['Done job'], 'deselecting a chip removes its jobs');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#ds-console .job-filter')].map(b=>b.querySelector('.n').textContent)`), ['0', '0', '1', '0', '1']);
    await navigate(panel.url, ready);
    assert.deepEqual(await pressed('[data-state]'), ['done'], 'job state selection survives a reload');
  });
});

test('opening the console on Hands preselects Hands for that opening and shows hand events posted to the activity history', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(!localStorage.getItem('panel.logSources'))localStorage.setItem('panel.logSources','["app"]');localStorage.setItem('xrb.hands.tab','log')` });
    await navigate(new URL('/hands/', panel.url).href, ready, { loading: true });
    await until(`!!document.querySelector('.hands-adjustment-tabs [data-tab="setup"]')`);
    assert.equal(await evaluate(`!!document.querySelector('#hands-log, #hands-log-panel, #hands-log-clear, .hands-adjustment-tabs [data-tab="log"]')`), false, 'the Hands page has no Log tab of its own');
    await until(`localStorage.getItem('xrb.hands.tab')!=='log'`);
    assert.equal(await evaluate(`document.querySelector('.hands-adjustment-tabs [aria-selected="true"]')?.dataset.tab`), 'setup', 'a remembered Log tab opens the first tab instead');
    // The dot marks errors that arrive on the console's live stream; one posted before the stream connects comes in with
    // the history read and lights nothing. The Hands tabs can be drawn before the console connects (it connects when it
    // starts that read), so post once the read is done and the stream it then listens to is open.
    await until(`document.xrbConsole.activityReady.then(()=>document.xrbConsole.events?.readyState===1)`);
    await evaluate(`fetch('/api/activity',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source:'hands',level:'err',text:'Mesh: fixture failure'})})`);
    await until(`!document.querySelector('[data-console-item="log"] .ds-console-alert').hidden`);
    assert.equal(await evaluate(`document.querySelector('[data-console-item="log"]').getAttribute('aria-label')`), 'Logs (new errors)', 'an error while Logs is unseen marks the Logs item');
    assert.ok(await evaluate(`(()=>{const d=document.querySelector('[data-console-item="log"] .ds-console-alert').getBoundingClientRect(),r=document.createRange();r.selectNodeContents(document.querySelector('[data-console-item="log"] span'));const t=r.getBoundingClientRect(),xHeight=t.top+t.height*0.58;return Math.abs((d.top+d.bottom)/2-xHeight)<=1.5})()`), 'the red dot sits on the middle of the Logs text');
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    assert.equal(await evaluate(`document.querySelector('[data-console-item="log"] .ds-console-alert').hidden`), true, 'seeing Logs clears the mark');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#log-sources [aria-pressed="true"]')].map(b=>b.dataset.source)`), ['hands'], 'Hands is preselected on the Hands page');
    await until(`[...document.querySelectorAll('#run-log .entry')].some(e=>e.textContent.includes('Mesh: fixture failure'))`);
    assert.equal(await evaluate(`[...document.querySelectorAll('#run-log .entry')].every(e=>e.dataset.source==='hands')`), true);
    assert.equal(await evaluate(`localStorage.getItem('panel.logSources')`), '["app"]', 'the preset is not saved over the user\'s selection');
    await evaluate(`document.querySelector('.ds-console-close').click()`);
    await navigate(panel.url, ready);
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#log-sources [aria-pressed="true"]')].map(b=>b.dataset.source)`), ['app'], 'Apps keeps the saved selection');
    await evaluate(`document.querySelector('#log-sources [data-source="app"]').click()`);
    // On this page the hand event exists only through the console's history read, which starts once the page is ready
    // and can still be in flight here; it draws the log before resolving.
    await evaluate(`document.xrbConsole.activityReady.then(()=>true)`);
    assert.ok(await evaluate(`[...document.querySelectorAll('#run-log .entry')].some(e=>e.dataset.source==='hands'&&e.textContent.includes('Mesh: fixture failure'))`), 'hand events show on every page');
  });
});

test('a job link opens the console on that job, expanded and in view, on Apps and Plugins', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t);
  const ids: number[] = [];
  for (let i = 0; i < 14; i++) { const job = panel.panel.jobs.start('web-build', null, `Job ${i}`, async ctx => { for (let n = 0; n < 30; n++) ctx.line(`job ${i} line ${n}`); }); await panel.panel.jobs.wait(job); ids.push(job.id); }
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.jobStates','["failed"]')` });
    for (const route of ['', 'plugins/']) {
      await navigate(`${panel.url}${route}?job=${ids[3]}`, ready);
      await until(`!document.querySelector('#ds-console').hidden && document.querySelector('details[data-job="${ids[3]}"]')?.open===true`);
      assert.equal(await evaluate(`document.querySelector('#activity-jobs-tab').getAttribute('aria-selected')`), 'true');
      assert.equal(await evaluate(`document.querySelector('.ds-console-title').textContent`), 'Jobs');
      assert.equal(await evaluate(`new URLSearchParams(location.search).has('job')`), false, 'the link is consumed');
      assert.equal(await evaluate('location.pathname'), `/${route}`, 'the page stays where the link pointed');
      await until(`(()=>{const c=document.querySelector('details[data-job="${ids[3]}"]').closest('.item').getBoundingClientRect(),l=document.querySelector('#jobs').getBoundingClientRect();return c.top>=l.top-1&&c.top<l.bottom})()`);
      assert.ok(JSON.parse(await evaluate(`localStorage.getItem('panel.jobStates')`)).includes('done'), 'a state filter that hid the job lets it through');
      await evaluate(`localStorage.setItem('panel.jobStates','["failed"]')`);
    }
  });
});

test('Apps Settings omits the Hands group on Headset and keeps it on Desktop, Station and Browser', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    for (const [label, change, hands] of [['Desktop', {}, true], ['Station', { platform: 'station' }, true], ['Browser', { target: 'webxr' }, true], ['Headset', { target: 'webxr', platform: 'headset' }, false]] as const) {
      const p = await f.get('plain'), manifest: any = { ...p.manifest, ...change };
      if (!('platform' in change)) delete manifest.platform;
      if (!('target' in change)) delete manifest.target;
      const saved = await f.request('PUT', '/api/projects/plain/manifest', { manifest, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
      assert.equal(saved.status, 200, `${label}: ${JSON.stringify(saved.json)}`);
      await navigate(`${f.server.url}?project=plain`, `!!document.querySelector('#projects [data-id="plain"]')`);
      await evaluate(`document.querySelector('#projects [data-id="plain"]').click()`);
      for (let i = 0; i < 100 && !(await evaluate(`document.querySelector('#projects .proj.selected')?.dataset.id==='plain' && !!document.querySelector('.project-hero')`)); i++) await sleep(50);
      await sleep(300);
      assert.equal(await evaluate(`!!document.querySelector('#component-settings [name="handPreset"]')`), hands, `${label}: Hands group ${hands ? 'shown' : 'hidden'}`);
      if (!hands) assert.equal(await evaluate(`[...document.querySelectorAll('#component-settings h2, .component-settings-card h2')].some(h=>h.textContent==='Hands')`), false);
    }
  });
});

test('each console tab scrolls as one full-width container down to its last item, clear of the status bar, with no inset box', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const panel = await fixture(t, true);
  for (let i = 0; i < 20; i++) await panel.panel.jobs.wait(panel.panel.jobs.start('web-build', null, `Scroll job ${i}`, async ctx => ctx.line('output')));
  (panel.panel.runner as any).s = { ...panel.panel.runner.state(), projectId: 'sample', phase: 'running', channelUrl: `ws://127.0.0.1:${await freePort()}/` };
  t.after(() => { (panel.panel.runner as any).s = { ...panel.panel.runner.state(), phase: 'idle' }; });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.activityOpen','1');localStorage.setItem('panel.activityHeight','600');localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.debugPreset.sample','')` });
    await navigate(panel.url, ready);
    for (let i = 0; i < 100 && !panel.hub.size; i++) await sleep(20);
    for (let i = 0; i < 120; i++) panel.hub.send('run-log', `${(i / 10).toFixed(3)} [host] line ${i}`);
    const check = (tab: string, last: string) => evaluate(`(async()=>{document.querySelector('#activity-${tab}-tab[aria-selected=false]')?.click();await new Promise(requestAnimationFrame);
      const panel=document.querySelector('#activity-${tab}');panel.scrollTop=panel.scrollHeight;await new Promise(requestAnimationFrame);
      const item=${last},b=item.getBoundingClientRect(),body=document.querySelector('.ds-console-body').getBoundingClientRect(),bar=document.querySelector('.ds-status-bar').getBoundingClientRect();
      const inner=[...panel.querySelectorAll('*')].filter(e=>e!==panel&&e.scrollHeight>e.clientHeight+1&&['auto','scroll'].includes(getComputedStyle(e).overflowY)&&!e.closest('pre, details'));
      const p=panel.getBoundingClientRect(),boxed=[...panel.querySelectorAll(':scope > *')].filter(e=>{const c=getComputedStyle(e);return parseFloat(c.borderTopWidth)>0&&parseFloat(c.borderTopLeftRadius)>0&&!e.classList.contains('empty-note')});
      return {fullWidth:Math.abs(p.left)<1&&Math.abs(p.right-innerWidth)<1,boxed:boxed.map(e=>e.id),scrolls:panel.scrollHeight>panel.clientHeight,inBody:b.bottom<=body.bottom+1,aboveBar:b.bottom<=bar.top,panelInBody:panel.getBoundingClientRect().bottom<=bar.top,inner:inner.map(e=>e.id||e.className).slice(0,4)}})()`);
    await until(`document.querySelectorAll('#run-log .entry').length>=100`);
    const logs = await check('log', `[...document.querySelectorAll('#run-log .entry')].at(-1)`);
    assert.deepEqual(logs, { fullWidth: true, boxed: [], scrolls: true, inBody: true, aboveBar: true, panelInBody: true, inner: [] }, 'Logs: the last line scrolls fully into view');
    assert.deepEqual(await evaluate(`(()=>{const c=getComputedStyle(document.querySelector('#ds-console')),b=getComputedStyle(document.querySelector('.ds-console-body')),p=getComputedStyle(document.querySelector('#activity-log'));return [c.paddingBottom,b.marginTop,p.paddingTop,p.paddingBottom]})()`), ['0px', '0px', '16px', '16px'], 'the space above and below the rows scrolls with them, so rows meet the tab line and the status bar mid-scroll');
    // Pinned to the end: a new line keeps the newest line in view.
    panel.hub.send('run-log', '99.000 [host] newest line');
    await until(`(()=>{const p=document.querySelector('#activity-log'),e=[...document.querySelectorAll('#run-log .entry')].at(-1);return e.textContent.includes('newest line')&&e.getBoundingClientRect().bottom<=p.getBoundingClientRect().bottom+1})()`);
    const jobs = await check('jobs', `[...document.querySelectorAll('#jobs > .item')].at(-1)`);
    assert.deepEqual(jobs, { fullWidth: true, boxed: [], scrolls: true, inBody: true, aboveBar: true, panelInBody: true, inner: [] }, 'Jobs: the last job scrolls fully into view');
    await evaluate(`document.querySelector('#activity-debug-tab').click()`);
    await until(`document.querySelectorAll('#run-debug > .app-debug-card').length>=4`);
    // A short window: the drawer is capped at 70% of it, so two widget rows need the tab to scroll.
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 520, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    const debug = await check('debug', `[...document.querySelectorAll('#run-debug > .app-debug-card')].at(-1)`);
    assert.deepEqual(debug, { fullWidth: true, boxed: [], scrolls: true, inBody: true, aboveBar: true, panelInBody: true, inner: [] }, 'Debug: the last widget row scrolls fully into view, no widget scrolls on its own');
  });
});

test('the open console shrinks the workspace scrollport without adding an outer page scrollbar', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const panel = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string, message = js) => { for (let i = 0; i < 100; i++) { if (await evaluate(js)) return; await sleep(50); } assert.fail(message); };
    const noOuterScroll = `document.scrollingElement.scrollHeight<=innerHeight+1 && document.scrollingElement.scrollTop===0 &&
      ![...document.querySelectorAll('.ds-scrollbar-y:not([hidden])')].some(b=>b.getAttribute('aria-controls')===document.scrollingElement.id)`;
    const workspace = `document.querySelector('body > .ds-workspace-layout:not([hidden]), body > #hands-app > .ds-workspace-layout:not([hidden])')`;
    for (const [width, height] of [[1440, 900], [850, 740]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      for (const route of ['/', '/plugins/', '/settings/', '/hands/', '/debug/', '/calibration/', '/design']) {
        await navigate(new URL(route, panel.url).href, `${ready} && !!${workspace} && !!document.querySelector('link[data-ds-console-layout]')?.sheet`);
        await evaluate(`document.xrbConsole.show('debug')`);
        for (const [key, drawerHeight] of [['End', 160], ['Home', Math.round(height * .7)]] as const) {
          await evaluate(`document.querySelector('.ds-console-resize').dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`);
          const layout = `(()=>{const m=${workspace}?.getBoundingClientRect(),d=document.querySelector('#ds-console').getBoundingClientRect();
            return !!m && Math.abs(m.bottom-d.top)<=1 && Math.round(d.height)===${drawerHeight} && (${noOuterScroll})})()`;
          await until(layout, `${route} at ${width}x${height}: ${drawerHeight}px drawer leaves only the workspace scrollport above it`);
        }
        await evaluate(`document.xrbConsole.hide()`);
        assert.equal(await evaluate(`getComputedStyle(document.body).paddingBottom`), '30px', 'closing restores only the status-bar reserve');
      }
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(panel.url, `${ready} && !document.body.hasAttribute('data-ds-scrollbar')`);
    await evaluate(`{const filler=document.createElement('div'),style=document.createElement('style');
      filler.id='fixture-content';filler.style.cssText='height:80px;grid-column:1/-1';
      style.textContent='#dashboard > :not(#fixture-content){display:none!important}';document.head.append(style);${workspace}.append(filler);
      document.xrbConsole.show('log');document.querySelector('.ds-console-resize').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));}`);
    await until(`${noOuterScroll} && ${workspace}.scrollHeight<=${workspace}.clientHeight+1`);
    await evaluate(`document.xrbConsole.hide()`);
    await until(noOuterScroll);
    await evaluate(`document.xrbConsole.show('log');document.querySelector('#fixture-content').style.height='3000px'`);
    for (let i = 0; i < 100 && !panel.hub.size; i++) await sleep(20);
    for (let i = 0; i < 120; i++) panel.hub.send('run-log', `${(i / 10).toFixed(3)} [host] Fixture line ${i}`);
    await until(`!!document.querySelector('.ds-scrollbar-y[aria-controls="dashboard"]') && !!document.querySelector('.ds-scrollbar-y[aria-controls="activity-log"]')`);
    const tracks = await evaluate(`(()=>{const page=${workspace}, log=document.querySelector('#activity-log'),d=document.querySelector('#ds-console').getBoundingClientRect();
      const track=e=>document.querySelector('.ds-scrollbar-y[aria-controls="'+e.id+'"]')?.getBoundingClientRect();
      const p=track(page),l=track(log);page.scrollTop=1e6;log.scrollTop=1e6;
      return {workspace:!!p&&p.bottom<=d.top+1&&page.scrollTop>0,log:!!l&&l.top>=d.top&&l.bottom<=d.bottom&&log.scrollTop>0,
        last:document.querySelector('#fixture-content').getBoundingClientRect().bottom<=d.top+1,outer:${noOuterScroll}}})()`);
    assert.deepEqual(tracks, {workspace:true,log:true,last:true,outer:true}, 'workspace end and logs scroll independently in their own areas');
    const position = await evaluate(`(${workspace}.scrollTop=160,${workspace}.scrollTop)`);
    await evaluate(`document.xrbConsole.hide()`);
    await sleep(150);
    assert.equal(await evaluate(`document.scrollingElement.scrollTop`), position, 'closing returns to the same position in the ordinary page scroll');
    assert.equal(await evaluate(`!!document.querySelector('.ds-scrollbar-y[aria-controls="dashboard"],.ds-scrollbar-y[aria-controls="activity-log"]')`), false, 'no workspace or drawer track remains duplicated when closed');
    await evaluate(`document.xrbConsole.show('log')`);
    assert.equal(await evaluate(`${workspace}.scrollTop`), position, 'opening transfers the same position into the workspace');
  });
});

// Intent: the main scrollbar keeps the space it has below the header and above the status bar when a drawer opens, at
// every drawer height, while the drawer is dragged and at both ends of the scroll; and once a tall drawer leaves the left
// list no scrolling of its own, its headings scroll with their cards. Source: with a drawer open the bar touched the header
// and the drawer's edge, and a list heading stuck mid-page over a card.
test('the main scrollbar keeps its closed-drawer gaps below the header and above the open drawer', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const workspace = `document.querySelector('body > .ds-workspace-layout:not([hidden]), body > #hands-app > .ds-workspace-layout:not([hidden])')`;
    const gaps = (open: boolean) => evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const scroller=${open ? workspace : 'document.scrollingElement'},bar=document.querySelector('.ds-scrollbar-y[aria-controls="'+scroller.id+'"]:not([hidden])');
      if(!bar)return null;const b=bar.getBoundingClientRect(),end=document.querySelector('${open ? '#ds-console' : '.ds-status-bar'}').getBoundingClientRect().top;
      return [Math.round(b.top-document.querySelector('.ds-app-bar').getBoundingClientRect().bottom),Math.round(end-b.bottom)]})()`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 833, deviceScaleFactor: 1, mobile: false });
    for (const route of ['/', '/plugins/', '/settings/', '/debug/', '/calibration/', '/design']) {
      await navigate(new URL(route, panel.url).href, `${ready} && !!${workspace} && !!document.querySelector('link[data-ds-console-layout]')?.sheet && !document.body.hasAttribute('data-ds-scrollbar')`);
      await evaluate(`{const filler=document.createElement('div');filler.style.cssText='height:3000px;grid-column:1/-1';${workspace}.append(filler);document.xrbConsole.hide();scrollTo(0,0)}`);
      const closed = await gaps(false);
      assert.ok(closed && closed[0] > 2 && closed[1] > 2, `${route}: the closed page bar has its gaps ${JSON.stringify(closed)}`);
      await evaluate(`document.xrbConsole.show('log')`);
      for (const key of ['End', 'Home']) {
        await evaluate(`document.querySelector('.ds-console-resize').dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`);
        for (const scroll of [0, 1e6]) {
          await evaluate(`${workspace}.scrollTop=${scroll}`);
          assert.deepEqual(await gaps(true), closed, `${route}: drawer resized with ${key}, scrolled to ${scroll ? 'the end' : 'the top'}`);
        }
      }
      // The tallest drawer, scrolled to the end: each list heading is still at its section's top, not stuck below the header.
      if (route === '/') assert.deepEqual(await evaluate(`({inline:document.querySelector('#projects').hasAttribute('data-project-footer-inline'),
        moved:[...document.querySelectorAll('#projects .ds-sidebar-list-label')].map(l=>Math.round(l.getBoundingClientRect().top-l.parentElement.getBoundingClientRect().top)).filter(d=>d!==0)})`), { inline: true, moved: [] });
      const handle = await evaluate(`(()=>{const r=document.querySelector('.ds-console-resize').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handle.x, y: handle.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x: handle.x, y: handle.y });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: handle.x, y: handle.y + 150 });
      assert.equal(await evaluate(`document.body.classList.contains('ds-console-resizing')`), true, `${route}: the drawer is being dragged`);
      assert.deepEqual(await gaps(true), closed, `${route}: while the drawer is dragged`);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, x: handle.x, y: handle.y + 150 });
    }
  });
});

test('with the console open on Apps, the status bar keeps the standard page inset, the drawer follows the content gutters, and the sidebar and scrollbar stay aligned', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected','sample');localStorage.setItem('panel.activityOpen','1');localStorage.setItem('panel.activityTab','jobs')` });
    for (const width of [1500, 2200, 1000]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      await navigate(panel.url, `${ready} && !!document.querySelector('.component-settings-card .card-collapse') && !!document.querySelector('#projects .nav-tabs [role="tab"], #projects .nav-tabs .ds-tab')`);
      // A needed Update is the bar's last item, at its right end.
      const x = await evaluate(`(()=>{const box=s=>document.querySelector(s).getBoundingClientRect();
        document.xrbStatusBar.set('restart',{needed:false});document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'});
        const panel=document.querySelector('#activity-jobs'),s=getComputedStyle(panel),p=panel.getBoundingClientRect();
        const header=getComputedStyle(document.querySelector('.ds-app-bar'));
        return {sidebar:box('#projects').left,card:box('.component-settings-card').right,title:box('.ds-console-title').left,chevron:box('.ds-console-close').right,
          moreInset:box('[data-status-menu="more"]').left,endInset:document.documentElement.clientWidth-box('[data-status-item="update"]').right,
          pageInset:{left:parseFloat(header.paddingLeft),right:parseFloat(header.paddingRight)},
          line:{left:p.left+parseFloat(s.paddingLeft),right:p.right-parseFloat(s.paddingRight)}}})()`);
      const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 2, `${width}px: ${what} ${JSON.stringify(x)}`);
      near(x.title, x.sidebar, 'the console title starts at the sidebar card left edge');
      near(x.line.left, x.sidebar, 'console lists start at the sidebar card left edge');
      near(x.chevron, x.card, 'the Hide chevron ends at the content card right edge');
      near(x.line.right, x.card, 'console lists end at the content card right edge');
      // The requested Hands alignment uses the same window inset as the header, even when Apps content is centered.
      near(x.moreInset, x.pageInset.left, 'More uses the standard left page inset');
      near(x.endInset, x.pageInset.right, 'the maintenance item at the right end uses the standard right page inset');
      // Asked for wide monitors: the content keeps its capped width while the page scrollbar sits at the window edge, as on
      // narrower windows, and the sidebar starts level with the content.
      const edges = await evaluate(`(async()=>{const track=()=>document.querySelector('.ds-scrollbar-y[aria-controls="dashboard"]:not([hidden])');
        for(let i=0;i<100&&!track();i++)await new Promise(r=>setTimeout(r,50));
        const box=e=>e.getBoundingClientRect(),side=box(document.querySelector('#projects')),bar=track()&&box(track());
        const first=box([...document.querySelectorAll('#dashboard :is(.card, .ds-card)')].find(e=>!e.closest('#projects')&&box(e).height>0));
        const splitter=box(document.querySelector('#dashboard > .ds-sidebar-splitter'));
        return {inset:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-scrollbar-inset')),trackEnd:bar?innerWidth-bar.right:null,
          sidebarTop:side.top,contentTop:first.top,sidebarEnd:side.right,contentStart:first.left,splitter:{left:splitter.left,right:splitter.right}}})()`);
      const level = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1, `${width}px: ${what} ${JSON.stringify(edges)}`);
      level(edges.sidebarTop, edges.contentTop, 'the sidebar card starts level with the first content card');
      assert.notEqual(edges.trackEnd, null, `${width}px: the workspace scrolls and shows its scrollbar`);
      level(edges.trackEnd, edges.inset, 'the page scrollbar sits at the window right edge');
      level(edges.splitter.left, edges.sidebarEnd, 'the sidebar resize handle starts at the sidebar right edge');
      level(edges.splitter.right, edges.contentStart, 'and fills the gap up to the content');
      assert.equal(await evaluate(`(()=>{const look=e=>{const s=getComputedStyle(e,'::after'),c=getComputedStyle(e.closest('button'));return [e.className,s.width,s.height,s.borderRightWidth,s.borderBottomWidth,s.transform,s.borderRightColor,c.width,c.height].join()};return look(document.querySelector('.ds-console-close .card-chevron'))===look(document.querySelector('.component-settings-card:not([data-collapsed]) .card-chevron'))})()`), true, 'the Hide chevron is the Settings card chevron');
    }
  });
});
test('the Logs dot clears when a new run empties the log list while Logs is not open', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const panel = await fixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await navigate(panel.url, ready, { loading: true });
    await until(EVENTS_OPEN);
    await evaluate(`document.querySelector('[data-console-item="jobs"]').click()`);
    // An error line lights the Logs dot while Logs is unseen; a new run then starts over with no other lines.
    panel.panel.runner.emit('log', 'Error: fixture failure');
    await until(`!document.querySelector('[data-console-item="log"] .ds-console-alert').hidden`);
    panel.panel.runner.emit('state', { ...panel.panel.runner.state(), phase: 'starting', startedMs: 1 });
    await until(`document.querySelector('[data-console-item="log"] .ds-console-alert').hidden`);
    assert.equal(await evaluate(`document.querySelector('[data-console-item="log"]').getAttribute('aria-label')`), 'Logs', 'an empty log list leaves no unread error to mark');
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#log-empty')?.textContent`), 'No logs yet.', 'Logs opens on the empty list');
  });
});
// Intent: the Logs dot lights only for errors of the app or XR Build, not for the embedded browser's own harmless startup
// lines, while a real browser error still lights it. Source: the dot lit after every desktop run on a Windows PC.
test("the browser's harmless startup lines leave the Logs dot off, and a real browser error lights it", { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const panel = await fixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    const dot = `!document.querySelector('[data-console-item="log"] .ds-console-alert').hidden`;
    await navigate(panel.url, ready, { loading: true });
    await until(EVENTS_OPEN);
    await evaluate(`document.querySelector('[data-console-item="jobs"]').click()`);
    for (const line of HARMLESS_BROWSER_LINES) panel.panel.runner.emit('log', line);
    // The status bar draws the dot synchronously as a line arrives, so once the last line's row is drawn the dot is final.
    await until(`[...document.querySelectorAll('#run-log .entry')].some(e=>e.textContent.includes(${JSON.stringify(HARMLESS_BROWSER_LINES.at(-1))}))`);
    assert.equal(await evaluate(dot), false, 'the harmless lines arrived while Logs was unseen and lit nothing');
    panel.panel.runner.emit('log', BROWSER_GPU_EXIT);
    await until(dot);
  });
});

// More groups the visibility checkboxes under Panels, separated from the maintenance actions.
// Every tab starts shown and the choice is kept across reloads.
test('More\'s checkboxes keep tab visibility across pages and follow a drag without reopening', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    const shownReady = `!!document.xrbConsole && !!document.querySelector('.ds-status-bar [data-console-item="log"]')`;
    const bar = `[...document.querySelectorAll('.ds-status-bar [role=tablist] > [role=tab]')].map(t=>t.dataset.consoleItem).join()`;
    const menu = `[...document.querySelectorAll('.ds-status-more-menu > :not([hidden])')].flatMap(e=>e.matches('[role=group]')
      ? [document.getElementById(e.getAttribute('aria-labelledby')).textContent, ...[...e.querySelectorAll('[role=menuitemcheckbox]')].map(b=>b.textContent+':'+b.getAttribute('aria-checked'))]
      : [e.matches('hr')?'---':e.textContent])`;
    const openMore = () => evaluate(`(()=>{if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();return true})()`);
    const tick = (id: string) => evaluate(`document.querySelector('[data-status-show="${id}"]').click()`);
    const contribute = () => evaluate(`window.recordings=document.xrbConsole.registerTab({id:'recordings',label:'Recordings'});true`);
    await navigate(new URL('/calibration/', panel.url).href, shownReady, { loading: true });
    await contribute();
    assert.equal(await evaluate(bar), 'jobs,log,debug,recordings', 'every tab starts shown, a contributed one too');
    await openMore();
    assert.deepEqual(await evaluate(menu), ['Panels', 'Jobs:true', 'Logs:true', 'Debug:true', 'Recordings:true', '---', 'Rebuild', 'Restart']);
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true})`);
    assert.deepEqual(await evaluate(menu), ['Panels', 'Jobs:true', 'Logs:true', 'Debug:true', 'Recordings:true', '---', 'Rebuild', 'Restart']);
    const focusByKey = (key: string) => evaluate(`(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true })); return document.activeElement.textContent.trim(); })()`);
    assert.equal(await focusByKey('End'), 'Restart');
    assert.equal(await focusByKey('ArrowUp'), 'Rebuild');
    assert.equal(await focusByKey('Home'), 'Jobs');
    await evaluate(`document.xrbStatusBar.set('restart',{needed:false})`);
    await tick('debug');
    assert.equal(await evaluate(bar), 'jobs,log,recordings', 'an unticked tab leaves the bar');
    assert.deepEqual(await evaluate(`[document.querySelector('.ds-status-more-menu').hidden,document.querySelector('[data-status-show="debug"]').getAttribute('aria-checked')]`), [false, 'false'], 'More stays open with Debug unticked');
    // Hiding a tab the drawer does not show leaves the drawer on its view; hiding the shown one closes the drawer.
    await evaluate(`document.body.click();document.querySelector('[data-console-item="jobs"]').click()`);
    await openMore();
    await tick('recordings');
    assert.deepEqual(await evaluate(`[document.xrbConsole.open,document.xrbConsole.tab]`), [true, 'jobs']);
    await tick('jobs');
    assert.equal(await evaluate(`document.xrbConsole.open`), false, 'hiding the shown tab closes the drawer');
    await tick('recordings');
    assert.equal(await evaluate(bar), 'log,recordings');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [role=tab]')].map(t=>t.tabIndex)`), [0, -1], 'with Jobs (the current tab) hidden, the first shown tab keeps the one Tab stop');
    for (const page of ['/calibration/', '/plugins/']) {
      await navigate(new URL(page, panel.url).href, shownReady, { loading: true });
      await contribute();
      assert.equal(await evaluate(bar), 'log,recordings', `${page}: the choice is kept`);
      await openMore();
      assert.deepEqual(await evaluate(menu), ['Panels', 'Jobs:false', 'Logs:true', 'Debug:false', 'Recordings:true', '---', 'Rebuild', 'Restart'], `${page}: More shows the kept choice`);
      await evaluate(`document.body.click()`);
    }
    await evaluate(`window.recordings.dispose();true`);
    await openMore();
    await tick('jobs'); await tick('debug');
    const afterDrop = await evaluate(`(() => {
      const from = document.querySelector('#activity-jobs-tab'), to = document.querySelector('#activity-debug-tab');
      const rect = to.getBoundingClientRect();
      const at = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: rect.right - 2, clientY: rect.top + 4 };
      from.dispatchEvent(new DragEvent('dragstart', at));
      to.dispatchEvent(new DragEvent('dragover', at));
      to.dispatchEvent(new DragEvent('drop', at));
      const result = { open: !document.querySelector('.ds-status-more-menu').hidden, bar: ${bar}, menu: ${menu} };
      from.dispatchEvent(new DragEvent('dragend', at));
      return result;
    })()`);
    assert.deepEqual(afterDrop, {
      open: true,
      bar: 'log,debug,jobs',
      menu: ['Panels', 'Logs:true', 'Debug:true', 'Jobs:true', '---', 'Rebuild', 'Restart'],
    }, 'the reported stale order is gone at drop, without closing More');
    await tick('debug');
    assert.equal(await evaluate(bar), 'log,jobs');
    await tick('debug');
    assert.equal(await evaluate(bar), 'log,debug,jobs', 'Debug returns between Logs and Jobs');
    const groups = await evaluate(`(async () => {
      const { drawStatusBar } = await import('/features/console/status-bar.tsx');
      const menu = document.createElement('div'), view = drawStatusBar(document.createElement('footer'), menu, {});
      const shape = () => [...menu.children].filter(e => !e.hidden).map(e => e.matches('hr') ? '---' : e.textContent.trim());
      const model = { moreExpanded: true, items: [], moreItems: [], reloading: { hidden: true }, working: { hidden: true } };
      try {
        view.publishTabs([{ id: 'jobs', label: 'Jobs', shown: true }]);
        view.publish(model); const panelsOnly = shape();
        const restart = { id: 'restart', label: 'Restart', inMenu: true };
        view.publish({ ...model, items: [restart] }); const noMoreItems = shape();
        view.publishTabs([]); const noTabs = shape();
        view.publish(model); return [panelsOnly, noMoreItems, noTabs, shape()];
      } finally { view.dispose(); }
    })()`);
    assert.deepEqual(groups, [['PanelsJobs'], ['PanelsJobs', '---', 'Restart'], ['Restart'], []], 'no leading, doubled or trailing separator when groups are empty');
  });
});

// Asked by the captain: opening or closing the bottom drawer leaves the side panel where it was. Sticky side panels count
// their offset from the scroller's padding once the drawer makes the workspace the scroller, so a missing offset moves them.
test('opening and closing the console leaves the side panel in place on Apps, Plugins, Settings, Hands and Debug', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const panel = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const sidePanel = `(async()=>{const find=()=>document.querySelector('#projects, #plugin-nav, #settings-nav, .hands-panel, #debug-sidebar');for(let i=0;i<250&&!(find()?.getBoundingClientRect().height>0);i++)await new Promise(r=>setTimeout(r,20));const e=find();const r=e.getBoundingClientRect();return {id:e.id,top:Math.round(r.top),left:Math.round(r.left)}})()`;
    const toggleLog = `document.querySelector('[data-console-item="log"]').click()`;
    const settled = (open: boolean) => `(async()=>{for(let i=0;i<100&&document.body.classList.contains('ds-console-open')!==${open};i++)await new Promise(r=>setTimeout(r,20));await new Promise(requestAnimationFrame);return ${sidePanel}})()`;
    const views = ['/', '/plugins/', '/settings/', '/hands/', '/debug/'].map(page => ({ page, width: 1280 }));
    views.push({ page: '/debug/', width: 1920 });
    for (const { page, width } of views) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await navigate(new URL(page, panel.url).href, ready, { loading: true });
      const closed = await evaluate(sidePanel);
      await evaluate(toggleLog);
      const opened = await evaluate(settled(true));
      const isOpen = await evaluate(`document.body.classList.contains('ds-console-open')`);
      if (page === '/debug/') {
        const gutters = await evaluate(`(()=>{const r=document.querySelector('#debug-root').getBoundingClientRect();return [r.left,innerWidth-r.right]})()`);
        assert.deepEqual(gutters, [0, 0], `${width}px: the open console leaves both window edges inside the Overlay scrollport`);
      }
      await evaluate(toggleLog);
      const closedAgain = await evaluate(settled(false));
      assert.ok(closed.id, `${page}: a side panel is on the page`);
      assert.equal(isOpen, true, `${page}: the Logs item opens the drawer`);
      assert.equal(opened.id, closed.id, `${page}: the same side panel is measured with the drawer open`);
      assert.deepEqual({ top: opened.top, left: opened.left }, { top: closed.top, left: closed.left }, `${page}: opening the drawer moved the side panel from ${JSON.stringify(closed)} to ${JSON.stringify(opened)}`);
      assert.deepEqual(closedAgain, closed, `${page}: closing the drawer returns the side panel to its place`);
    }
  });
});
