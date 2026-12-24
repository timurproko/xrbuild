import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Apps and Design Main use the same layout templates, card rhythm and document scrollbar track', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'design-layout' });
  await fs.mkdir(path.join(root, 'projects/unsorted/demo'), { recursive: true });
  await fs.writeFile(path.join(root, 'projects/unsorted/demo/xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app' }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace: root, port, developerMode: true });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  for (let i = 0; i < 8; i++) await panel.panel.jobs.wait(panel.panel.jobs.start('web-build', null, `Fixture ${i}`, async ctx => ctx.line('Local job output')));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    const pageBar = `.xrb-scrollbar-y[aria-controls="'+document.scrollingElement.id+'"]`;
    const appsCards = '#detail .workflow-host > .card, #detail .component-settings-card';
    const measure = (design: boolean) => evaluate(`(()=>{
      const header=document.querySelector('.xrb-app-bar'),layout=document.querySelector('${design ? '.design-layout' : '#dashboard'}'),sidebar=document.querySelector('${design ? '#states' : '#projects'}'),cards=[...document.querySelectorAll('${design ? '.component-catalog > .xrb-card' : appsCards}')],first=cards[0];
      const sh=sidebar.firstElementChild,style=getComputedStyle(layout),h=header.getBoundingClientRect(),r=layout.getBoundingClientRect(),s=sidebar.getBoundingClientRect(),card=first.getBoundingClientRect(),cs=getComputedStyle(first),a=cards[0].getBoundingClientRect(),b=cards[1].getBoundingClientRect(),bar=document.querySelector('${pageBar}').getBoundingClientRect();
      return {padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft],edges:[r.left,innerWidth-r.right],header:h.height,sidebar:s.width,sidebarHeading:[sh.getBoundingClientRect().height,getComputedStyle(sh).marginBottom],font:cs.fontFamily,contentLeft:card.left,firstTop:card.top-h.bottom,cardPadding:[cs.paddingTop,cs.paddingRight,cs.paddingLeft],cardGap:b.top-a.bottom,track:[bar.top,innerWidth-bar.right,bar.width,bar.height],gutter:innerWidth-document.documentElement.clientWidth,shared:layout.classList.contains('xrb-workspace-grid')&&sidebar.classList.contains('xrb-workspace-sidebar')};
    })()`);
    for (const width of [1900, 1280, 900, 390]) for (const theme of ['light', 'dark']) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 650, deviceScaleFactor: 1, mobile: false });
      await navigate(panel.url, `document.querySelectorAll('${appsCards}').length >= 2`);
      await evaluate(`window.xrbTheme.set('${theme}');document.xrbConsole.hide();const filler=document.createElement('div');filler.style.height='1200px';document.body.append(filler);scrollTo(0,0)`);
      await until(`!!document.querySelector('${pageBar}')`);
      const apps = await measure(false);
      await navigate(`${panel.url}design?case=main&state=all`, `document.querySelector('#design-main')?.dataset.fixtureReady==='true'&&!document.querySelector('[data-page-pending]')`);
      await until(`!!document.querySelector('${pageBar}')`);
      const design = await measure(true);
      assert.equal(design.shared, true);assert.equal(apps.shared, true);
      for (const key of ['padding','edges','sidebar','sidebarHeading','font','contentLeft','cardPadding','cardGap','track','gutter']) assert.deepEqual(design[key], apps[key], `${width}/${theme}: ${key}`);
      if (width > 700) {assert.equal(design.firstTop, apps.firstTop);assert.equal(design.header, apps.header);}
      assert.equal(await evaluate(`document.querySelector('#preview').parentElement.hidden`), true, 'Main has no second scroll document');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.component-catalog')).padding`), '0px', 'no nested catalog padding');
      await evaluate(`document.querySelector('${pageBar}').dispatchEvent(new WheelEvent('wheel',{deltaY:100,cancelable:true}))`);
      assert.ok(await evaluate(`scrollY`)>0);
      assert.ok(await evaluate(`(()=>{const s=getComputedStyle(document.documentElement),minimum=parseFloat(s.getPropertyValue('--sidebar-compact-w'))+parseFloat(s.getPropertyValue('--xrb-workspace-detail-min'))+parseFloat(s.getPropertyValue('--xrb-workspace-gap'))+2*parseFloat(s.getPropertyValue('--xrb-workspace-inline'));return document.documentElement.scrollWidth<=Math.max(innerWidth,minimum)+1&&(innerWidth>=minimum||document.documentElement.scrollWidth>=minimum)})()`),'narrow pages honor the shared side-by-side minimum without extra overflow');
    }
    await evaluate(`document.querySelector('[data-state="status"]').click()`);
    await until(`document.querySelector('#design-main').dataset.state==='status'`);
    assert.ok(await evaluate('scrollY') > 0, 'category selection scrolls the actual document');
    await evaluate(`document.querySelectorAll('[data-component-section]:not(#status)').forEach(section=>section.remove());scrollTo(0,0)`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 2000, deviceScaleFactor: 1, mobile: false });
    await until(`!document.querySelector('${pageBar}')`);
    await evaluate(`const picker=document.querySelector('#case');picker.value='install-dependencies';picker.dispatchEvent(new Event('change'))`);
    await until(`document.querySelector('#preview')?.contentDocument?.documentElement?.dataset.fixtureReady==='true'`);
    assert.equal(await evaluate(`document.querySelector('#design-main').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('#preview').parentElement.hidden`), false);
    assert.equal(await evaluate(`document.querySelector('#preview').getAttribute('sandbox')`), 'allow-scripts allow-same-origin');
  });
});
