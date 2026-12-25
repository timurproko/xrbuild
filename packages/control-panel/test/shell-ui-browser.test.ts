import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Activity header and Settings remain accessible in narrow/wide and light/dark layouts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..'), artifacts = process.env.XRB_TEST_ROOT ?? path.join(root, '.artifacts');
  await fs.mkdir(artifacts, { recursive: true });
  const workspace = await temporaryDirectory(t, { prefix: 'shell-ui' });
  await fs.mkdir(path.join(workspace, 'projects/Apps/sample'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/Apps/sample/xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  // This layout fixture exercises the multi-module All view; single-module navigation is covered separately.
  await fs.mkdir(path.join(workspace, 'plugins/settings-fixture'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'plugins/settings-fixture/xrb-plugin.json'), JSON.stringify({ title: 'Settings fixture', type: 'input', version: '0.1.0', settings: [{ key: 'enabled', label: 'Enabled', type: 'boolean', default: false }] }));
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port });
  onTeardown(t, () => panel.close());
  // Layout checks must not depend on real Git/network latency or passive admission work.
  panel.panel.remoteUpdates.git = async () => ({code:1,output:''});
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ send, evaluate, navigate }) => {
      const until = async (expression: string) => { for(let n=0;n<100;n++){if(await evaluate(expression))return;await sleep(30);}assert.fail(expression); };
      await navigate(panel.url, `!!document.querySelector('.proj') && !!document.querySelector('#activity-log-tab')`);
      for(let n=0;n<100&&!panel.hub.size;n++)await sleep(20);
      assert.ok(panel.hub.size,'the live output stream is attached');
      panel.hub.send('run-log', '0.001 [host] header check');
      panel.hub.send('run-log', '0.002 [tracker debug] debug check');
      panel.hub.send('run-log', '0.003 [pointer debug] pointer check');
      // Activity is the console drawer above the status bar: open it on Logs.
      await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
      await until(`document.querySelector('#run-log').textContent.includes('header check') && !!document.querySelector('#log-debug [data-source="pointer debug"]')`);
      // Hand-related lines (the tracker plugin and its debug output) are the one Hands source, with one Hands tag.
      assert.equal(await evaluate(`!!document.querySelector('#log-debug [data-source="tracker debug"]')`), false, 'no second Hands chip');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#run-log .entry')].filter(e=>e.textContent.includes('debug check')).map(e=>[e.dataset.source,e.querySelector('.badge').textContent])`), [['hands', 'Hands']], 'one Hands tag');
      assert.equal(await evaluate(`document.querySelector('#log-debug [data-source="pointer debug"] .xrb-filter-label').textContent`), 'pointer debug', 'other plugins keep their own debug chip');
      assert.deepEqual(await evaluate(`[...new Set([...document.querySelectorAll('#run-log .badge')].map(b=>b.textContent))].filter(t=>['Hands','Host','Pointer','hands','host','pointer'].includes(t)).sort()`), ['Hands', 'Host', 'Pointer'], 'row tags start with a capital letter');
      const completed = panel.panel.jobs.start('web-build', null, 'Completed check', async () => {});
      await panel.panel.jobs.wait(completed);
      await until(`document.querySelector('details[data-job="${completed.id}"]')?.closest('.item').querySelector('.state')?.textContent==='done'`);
      for (const width of [1500, 900, 500]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        for (const tab of ['jobs', 'log']) {
          await evaluate(`document.querySelector('#activity-${tab}-tab').click()`);
          const layout = await evaluate(`(() => {
            const head=document.querySelector('#xrb-console .xrb-tab-toolbar'), title=head.querySelector('.xrb-console-title'), center=head.querySelector('.xrb-tab-toolbar-center'), end=head.querySelector('.xrb-tab-toolbar-end');
            const a=title.getBoundingClientRect(),b=center.getBoundingClientRect(),c=end.getBoundingClientRect();
            // The title and the Hide button sit on the page's outer content edges: equal insets from the toolbar's sides.
            const hide=end.querySelector('.xrb-console-close'),hb=hide.getBoundingClientRect(),h=head.getBoundingClientRect();
            const svg={closest:()=>hide};
            const leftInset=a.left-h.left,rightInset=h.right-hb.right;
            const clear=end.querySelector('span:not([hidden]) .xrb-console-clear');
            return {leftInset,rightInset,hitWidth:svg.closest('button').getBoundingClientRect().width,clear:clear?.dataset.tooltip,clearHeight:clear?.getBoundingClientRect().height,visible:!document.querySelector('#activity-${tab}-filters').hidden,otherHidden:document.querySelector('#activity-${tab === 'jobs' ? 'log' : 'jobs'}-filters').hidden,
              title:title.innerText,plain:title.tabIndex===-1&&!head.querySelector('[role=tablist],.xrb-tab-indicator')&&getComputedStyle(title,'::after').content==='none', overlap:a.right>b.left+1||b.right>c.left+1,
              innerTools:!!document.querySelector('#activity-${tab} .log-filters'), height:head.getBoundingClientRect().height};})()`);
          assert.equal(layout.visible, true); assert.equal(layout.otherHidden, true); assert.equal(layout.plain, true); assert.equal(layout.title, tab === 'jobs' ? 'JOBS' : 'LOGS');
          assert.equal(layout.overlap, false, `${width}/${tab}`); assert.equal(layout.innerTools, false); assert.ok(layout.height < 55);
          assert.ok(Math.abs(layout.leftInset-layout.rightInset)<2, `balanced visible insets: ${JSON.stringify(layout)}`);
          assert.equal(layout.hitWidth, 28);
          assert.equal(layout.clear, 'Clear'); assert.equal(layout.clearHeight, 28, 'Clear matches the 28px toolbar controls');
        }
      }
      assert.equal(await evaluate(`!!document.querySelector('#log-debug [data-source="pointer debug"]')`), true);
      // Chips select: pressing Done shows only finished jobs, and the choice survives switching tabs.
      await evaluate(`document.querySelector('#activity-jobs-tab').click();document.querySelector('[data-state="done"]').click()`);
      await evaluate(`document.querySelector('#activity-log-tab').click();document.querySelector('#activity-jobs-tab').click()`);
      assert.equal(await evaluate(`document.querySelector('[data-state="done"]').getAttribute('aria-pressed')`), 'true');
      await evaluate(`document.querySelector('[data-state="done"]').click()`);
      assert.equal(await evaluate(`document.querySelector('[data-state="done"]').getAttribute('aria-pressed')`), 'false', 'pressing it again shows every job');
      let finish!: () => void, admitted!: () => void;
      const started = new Promise<void>(resolve => admitted = resolve);
      const active = panel.panel.jobs.start('host-rebuild', null, 'Running check', () => { admitted();return new Promise<void>(resolve => finish = resolve); });
      await started;
      await until(`document.querySelector('details[data-job="${active.id}"]')?.closest('.item').querySelector('.state')?.textContent==='running'`);
      await evaluate(`document.querySelector('#jobs-clear').click()`);
      for(let n=0;n<100&&panel.panel.jobs.get(completed.id);n++)await sleep(20);
      assert.equal(panel.panel.jobs.get(completed.id), undefined);
      assert.equal(panel.panel.jobs.get(active.id)?.state, 'running', 'X never stops active work');
      finish();await panel.panel.jobs.wait(active);
      assert.equal(await evaluate(`document.querySelector('#activity-jobs').hidden`), false, 'Clear clears jobs rather than closing the console');
      await evaluate(`document.querySelector('#activity-log-tab').click();document.querySelector('#log-clear').click()`);
      for (let i = 0; i < 30 && await evaluate(`document.querySelector('#run-log').textContent.includes('header check')`); i++) await sleep(100);
      assert.equal(await evaluate(`document.querySelector('#run-log').textContent.includes('header check')`), false);
      await evaluate(`document.querySelector('#activity-jobs-tab').focus()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight' });
      assert.equal(await evaluate(`document.activeElement.id`), 'activity-log-tab');
      await evaluate(`document.querySelector('#activity-jobs-tab').click()`);
      await navigate(panel.url, `document.querySelector('#activity-jobs-tab')?.getAttribute('aria-selected')==='true'`);
      const appsFavicon = await evaluate(`document.querySelector('link[rel=icon]').href`);
      await navigate(`${panel.url}settings/`, `!!document.querySelector('#panel-appearance') && !!document.querySelector('[data-settings-filter="all"]')`);
      assert.equal(await evaluate(`document.querySelector('[data-settings-filter="all"] .meta').textContent`), 'settings');
      assert.equal(await evaluate(`document.querySelector('[data-settings-filter="control-panel"] .meta').textContent`), 'core');
      const appsEmoji = await evaluate(`document.querySelector('[data-settings-filter="control-panel"] .plugin-symbol-emoji').textContent`);
      assert.ok(decodeURIComponent(appsFavicon).includes(appsEmoji), 'Settings Apps shares the favicon emoji');
      let previousFavicon = '', previousAppsFavicon = '';
      for (const theme of ['light', 'dark']) {
        await navigate(panel.url, `!!document.body && !document.body.classList.contains('workspace-pending') && !!document.querySelector('.proj')`);
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
        await sleep(100);
        const appsIdentity = await evaluate(`({favicon:document.querySelector('link[rel=icon]').href,filter:getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-detail-filter').trim()})`);
        assert.ok(appsIdentity.filter);
        assert.ok(decodeURIComponent(appsIdentity.favicon).includes(`filter:${appsIdentity.filter}`), 'Apps favicon uses the sidebar detail tint');
        if (previousAppsFavicon) assert.notEqual(appsIdentity.favicon, previousAppsFavicon, 'Apps favicon updates on theme change');
        previousAppsFavicon = appsIdentity.favicon;
        await navigate(`${panel.url}settings/`, `!!document.querySelector('#panel-appearance') && !!document.querySelector('[data-settings-filter="all"]')`);
        const detail = await evaluate(`(async () => {
          const {emojiFavicon}=await import('/design-system/design-system.js');
          const image=new Image();image.src=emojiFavicon(${JSON.stringify(appsEmoji)});await image.decode();
          const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
          const ctx=canvas.getContext('2d',{willReadFrequently:true});
          const filter=getComputedStyle(document.querySelector('.xrb-glyph-detail')).filter;
          ctx.filter=filter;ctx.drawImage(image,0,0,64,64);
          const pixels=ctx.getImageData(0,0,64,64).data,colors=new Set();
          for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]===255)colors.add([pixels[i],pixels[i+1],pixels[i+2]].join(','));
          const sample=value=>{ctx.clearRect(0,0,64,64);ctx.filter=value;ctx.fillStyle='white';ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)};
          return {colors:colors.size,tint:sample(filter),expected:sample(getComputedStyle(document.querySelector('[data-settings-filter="all"] .plugin-symbol-tinted')).filter)};
        })()`);
        assert.ok(detail.colors > 20, `Apps emoji retains shaded detail: ${detail.colors} colors`);
        assert.ok(Math.hypot(...detail.tint.map((value: number, i: number) => value - detail.expected[i])) < 12,
          `Apps tint matches other sidebar glyphs in ${theme}: ${JSON.stringify(detail)}`);
        for (const width of [1500, 900, 500]) {
          await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          const scroll = await evaluate(`(() => {const row=document.querySelector('[data-settings-filter="all"]'),list=row.parentElement,filler=document.createElement('div');filler.style.cssText='height:2000px;flex:none';filler.tabIndex=0;list.append(filler);filler.focus();list.scrollTop=300;const moved=list.scrollTop>0;row.focus();const restored=list.scrollTop===0;filler.remove();return {moved,restored};})()`);
          assert.deepEqual(scroll, { moved: true, restored: true }, 'keyboard focus reveals the first card after scrolling');
          const rendered = await evaluate(`(() => {
            const row=document.querySelector('[data-settings-filter="all"]'), list=row.parentElement;
            const r=row.getBoundingClientRect(),l=list.getBoundingClientRect();
            return {heading:!!document.querySelector('#settings-nav .settings-module-heading'),inside:r.top>=l.top,offset:parseFloat(getComputedStyle(row).outlineOffset),
              filter:getComputedStyle(row.querySelector('.plugin-symbol-tinted')).filter, favicon:document.querySelector('link[rel=icon]').href,
              globalCursor:!!document.querySelector('#app-preferences, [name=cursor]')};})()`);
          assert.equal(rendered.heading, false, 'no Module heading above the rows'); assert.equal(rendered.inside, true); assert.ok(rendered.offset < 0);
          assert.notEqual(rendered.filter, 'none'); assert.equal(rendered.globalCursor, false, 'Cursor is a per-app setting, not on the Settings page');
          if (width === 1500) {
            if (previousFavicon) assert.notEqual(rendered.favicon, previousFavicon, 'favicon tracks theme tint');
            previousFavicon = rendered.favicon;
            const image = await send('Page.captureScreenshot', { format: 'png' });
            await fs.writeFile(path.join(artifacts, `settings-${theme}.png`), Buffer.from(image.data, 'base64'));
          }
        }
      }
      await navigate(`${panel.url}settings/?module=control-panel`, `location.pathname==='/settings/'&&document.querySelector('#panel-appearance [name=theme]')?.value==='system'&&document.querySelector('[data-settings-filter="control-panel"]')?.getAttribute('aria-current')==='true'`);
      assert.equal(await evaluate(`document.querySelector('[data-settings-filter="control-panel"]').getAttribute('aria-current')`), 'true');
      // A stale local selection must not override a fresh Settings menu destination.
      await evaluate(`localStorage.setItem('panel.settingsFilter','control-panel');document.querySelector('#panel-menu-button').click();document.querySelector('#settings-open').click()`);
      for(let i=0;i<80&& !await evaluate(`location.pathname==='/settings/'&&!location.search&&document.querySelector('[data-settings-filter="all"]')?.getAttribute('aria-current')==='true'`);i++)await sleep(50);
      assert.equal(await evaluate(`document.querySelector('[data-settings-filter="all"]').getAttribute('aria-current')`),'true','Settings menu returns to All after the core selection');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-module]')].map(section=>section.dataset.settingsModule).sort()`),await evaluate(`[...document.querySelectorAll('[data-settings-filter]:not([data-settings-filter="all"])')].map(row=>row.dataset.settingsFilter).sort()`),'plain Settings includes every available core and plugin section');
      await navigate(`${panel.url}settings/?module=settings-fixture`, `document.querySelector('[data-settings-filter="settings-fixture"]')?.getAttribute('aria-current')==='true'`);
      assert.equal(await evaluate(`document.querySelectorAll('[data-settings-module]').length`),1,'explicit plugin settings link remains scoped');
      await navigate(`${panel.url}settings/?module=settings-fixture`, `document.querySelector('[data-settings-filter="settings-fixture"]')?.getAttribute('aria-current')==='true'`);
      await evaluate(`localStorage.setItem('panel.settingsFilter','settings-fixture');document.querySelector('#panel-menu-button').click();document.querySelector('#settings-open').click()`);
      for(let i=0;i<80&& !await evaluate(`location.pathname==='/settings/'&&!location.search&&document.querySelector('[data-settings-filter="all"]')?.getAttribute('aria-current')==='true'`);i++)await sleep(50);
      assert.equal(await evaluate(`document.querySelector('[data-settings-filter="all"]').getAttribute('aria-current')`),'true','Settings menu returns to All after a plugin selection');
    });
  } finally { await panel.close(); }
});
