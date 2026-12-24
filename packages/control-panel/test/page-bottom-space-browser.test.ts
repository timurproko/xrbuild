import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';
import {withBrowser,sleep} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('pages end the same distance above the status bar as their top padding: Hands fits the window; scrolled Debug, Settings and Plugins end there', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'page-bottom'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace');
  await fs.mkdir(repo);await fs.mkdir(path.join(workspace,'projects/unsorted/demo'),{recursive:true});
  await fs.writeFile(path.join(workspace,'projects/unsorted/demo/xrb-project.json'),JSON.stringify({name:'Demo',kind:'app'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({send,navigate,evaluate})=>{
    for(const [width,height] of [[1400,900],[1009,800],[1009,420]]){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await navigate(new URL('/hands/',panel.url).href,`!!document.querySelector('.xrb-status-bar')&&!!document.querySelector('.hands-viewport')`,{loading:true});
      await sleep(200);
      const hands=await evaluate(`(()=>{const v=document.querySelector('.hands-viewport').getBoundingClientRect(),h=document.querySelector('.xrb-app-bar').getBoundingClientRect(),b=document.querySelector('.xrb-status-bar').getBoundingClientRect();return {top:Math.round(v.top-h.bottom),bottom:Math.round(b.top-v.bottom),scroll:document.scrollingElement.scrollHeight-innerHeight}})()`);
      if(height>=600) assert.equal(hands.bottom,hands.top,`${width}px Hands: the viewer ends as far above the status bar as it starts below the header`);
      if(height>=600) assert.equal(hands.scroll,0,`${width}px Hands: the page does not scroll`);
      await navigate(new URL('/debug/',panel.url).href,`!!document.querySelector('.xrb-status-bar')&&!!document.querySelector('.debug-board-panel')`,{loading:true});
      await sleep(200);
      const debug=await evaluate(`(async()=>{document.scrollingElement.scrollTop=1e6;await new Promise(requestAnimationFrame);const p=document.querySelector('#debug-root').getBoundingClientRect(),h=document.querySelector('.xrb-app-bar').getBoundingClientRect(),b=document.querySelector('.xrb-status-bar').getBoundingClientRect();return {scrolls:document.scrollingElement.scrollHeight>innerHeight,bottom:Math.round(b.top-p.bottom),top:parseFloat(getComputedStyle(document.querySelector('main')).paddingTop)}})()`);
      if(debug.scrolls) assert.equal(debug.bottom,debug.top,`${width}px Debug: scrolled to the end, the page content ends as far above the status bar as the page's top padding`);
      for(const route of ['/settings/','/plugins/']){
        await navigate(new URL(route,panel.url).href,`!!document.querySelector('.xrb-status-bar')`,{loading:true});
        await sleep(1000);
        const page=await evaluate(`(async()=>{document.scrollingElement.scrollTop=1e6;await new Promise(requestAnimationFrame);const bar=document.querySelector('.xrb-status-bar').getBoundingClientRect().top,m=document.querySelector('main');const cards=[...m.querySelectorAll('.card, .xrb-card')].filter(c=>!c.closest('.xrb-workspace-sidebar')&&c.getBoundingClientRect().height>0);return {scrolls:cards.length>0&&document.scrollingElement.scrollHeight>innerHeight,bottom:Math.round(bar-Math.max(...cards.map(c=>c.getBoundingClientRect().bottom))),pad:parseFloat(getComputedStyle(m).paddingBottom)}})()`);
        if(page.scrolls) assert.equal(page.bottom,page.pad,`${width}px ${route}: scrolled to the end, the last card ends the page's bottom padding above the status bar`);
      }
    }
    // Scrollbars: the page's starts where the content starts, below the header; a sidebar's stays inside its content area.
    await send('Emulation.setDeviceMetricsOverride',{width:1400,height:700,deviceScaleFactor:1,mobile:false});
    for(const route of ['/']){
      await navigate(new URL(route,panel.url).href,`!!document.querySelector('.xrb-status-bar')&&!!document.querySelector('#projects')`,{loading:true});
      await evaluate(`{const side=document.querySelector('#projects'),list=side.querySelector('.xrb-workspace-sidebar-content, .xrb-sidebar-content')||side;list.style.paddingBottom='3000px';const b=document.createElement('div');b.style.height='3000px';document.body.append(b);scrollTo(0,0);}`);
      const bars=`(()=>{const side=document.querySelector('#projects');const all=[...document.querySelectorAll('.xrb-scrollbar-y')].filter(b=>getComputedStyle(b).display!=='none'&&!b.hidden&&b.getBoundingClientRect().height>0);const page=all.find(b=>b.getAttribute('aria-controls')===document.scrollingElement.id),own=all.find(b=>{const t=document.getElementById(b.getAttribute('aria-controls'));return t&&side.contains(t)});return !page||!own?JSON.stringify({ids:all.map(b=>b.getAttribute('aria-controls')),se:document.scrollingElement.id}):{page:Math.round(page.getBoundingClientRect().top),side:Math.round(own.getBoundingClientRect().top),card:Math.round(side.getBoundingClientRect().top),cardEnd:Math.round(side.getBoundingClientRect().bottom),area:Math.round((side.querySelector('[role="tablist"], .nav-tabs, .xrb-workspace-sidebar-heading')?.getBoundingClientRect().bottom)??side.getBoundingClientRect().top+1),listEnd:Math.round(Math.min(side.querySelector('.xrb-workspace-sidebar-content').getBoundingClientRect().bottom,side.getBoundingClientRect().bottom)),sideEnd:Math.round(own.getBoundingClientRect().bottom),start:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--xrb-workspace-block-start')),inset:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--xrb-scrollbar-inset')),header:Math.round(document.querySelector('.xrb-app-bar, .top').getBoundingClientRect().bottom)}})()`;
      let tops=null;for(let i=0;i<100&&(typeof (tops=await evaluate(bars))==='string');i++)await sleep(40);
      assert.equal(typeof tops,'object',String(tops));
      assert.ok(tops,`${route}: both the page and the sidebar show a scrollbar`);
      assert.equal(tops.page,tops.header+tops.start+tops.inset,`${route}: the page scrollbar starts where the content starts, below the header`);
      assert.ok(Math.abs(tops.side-(tops.area+16+tops.inset))<=1,`${route}: the sidebar scrollbar starts 16px below its tab header (else its card top), like the console's below its tab line`);
      assert.ok(Math.abs(Math.min(tops.cardEnd-1-16, tops.listEnd)-tops.inset-tops.sideEnd)<=1,`${route}: and ends inside the scrollable area above its footer`);
    }
  });
  const css=await fs.readFile(path.resolve(import.meta.dirname,'../ui/design-system/design-system.css'),'utf8');
  assert.match(css,/:is\(\.xrb-card, \.card\):last-child \{ margin-bottom: 0; \}/,'the last card of Settings, Plugins and every page adds no space of its own under it');
});
