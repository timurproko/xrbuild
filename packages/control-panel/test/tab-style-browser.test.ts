import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {REPO} from '../src/env.ts';
import {withBrowser,sleep} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';

// Control panel spec: shared thin tab and search indicators, and shared tab-block motion and bright selection.
test('text, activity, compact, legacy and icon tabs share underline geometry and selection motion',{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000},async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'tab-style'}),app=createServer({repo:REPO,workspace,port:await freePort()});
  app.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});app.server.listen(app.port,'127.0.0.1');await once(app.server,'listening');
  onTeardown(t,()=>app.close());
  await withBrowser(async({send,navigate,evaluate})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await navigate(app.url+'design?page=tabs',`document.getElementById('example-icon-setup')&&!document.querySelector('[data-page-pending]')`);
    await evaluate(`{const host=document.createElement('section');host.id='tab-style-fixtures';for(const [name,listClass,tabClass]of [['standard','xrb-tabs','xrb-tab'],['compact','xrb-tabs xrb-tabs-compact','xrb-tab'],['activity','activity-tabs','activity-tab'],['legacy','tabbar','tab']]){const card=document.createElement('section');card.className='xrb-card';card.innerHTML='<div '+(name==='activity'?'class="xrb-tab-toolbar"':'')+'><div id="test-tabs-'+name+'" class="'+listClass+'" role="tablist"><button type="button" class="'+tabClass+'" role="tab" data-tab="first" aria-selected="true">First</button><button type="button" class="'+tabClass+'" role="tab" data-tab="second" aria-selected="false">Second</button></div></div><div data-height-panel="first" style="height:70px">Short panel</div><div data-height-panel="second" style="height:230px" hidden>Tall panel</div>';card.addEventListener('click',event=>{const tab=event.target.closest('[role=tab]');if(!tab)return;for(const item of card.querySelectorAll('[role=tab]'))item.setAttribute('aria-selected',String(item===tab));for(const panel of card.querySelectorAll('[data-height-panel]'))panel.hidden=panel.dataset.heightPanel!==tab.dataset.tab;});host.append(card);}document.body.append(host);}`);
    for(let i=0;i<40&&!await evaluate(`document.querySelectorAll('#tab-style-fixtures .xrb-tab-indicator').length===4`);i++)await sleep(25);
    await evaluate(`window.xrbTheme.set('dark')`);
    const geometry=await evaluate(`(()=>{const lists=[...document.querySelectorAll('#tab-style-fixtures [role=tablist]'),document.querySelector('[aria-label="Icon tabs"]')];return lists.map(list=>{const selected=list.querySelector('[aria-selected=true]'),line=list.querySelector('.xrb-tab-indicator'),a=selected.getBoundingClientRect(),b=line.getBoundingClientRect(),divider=(list.closest('.xrb-tab-toolbar')??list).getBoundingClientRect(),s=getComputedStyle(line);return{height:b.height,radius:s.borderRadius,color:s.borderBottomColor,left:Math.abs(a.left-b.left),width:Math.abs(a.width-b.width),bottom:Math.abs(divider.bottom-b.bottom),fallback:getComputedStyle(selected,'::after').display,border:getComputedStyle(selected).borderBottomColor,selectedColor:getComputedStyle(selected).color,foreground:getComputedStyle(document.body).color}})})()`);
    for(const g of geometry){assert.equal(g.height,1);assert.equal(g.radius,'99px');assert.equal(g.color,geometry[0].color);assert.ok(g.left<.6&&g.width<.6&&g.bottom<.6,JSON.stringify(g));assert.equal(g.fallback,'none');assert.equal(g.selectedColor,g.foreground);assert.equal(g.border,'rgba(0, 0, 0, 0)');}
    const sidebar = await evaluate(`(() => {
      const selected = document.querySelectorAll('#design-nav [data-page][aria-current="true"]');
      return {
        count: selected.length,
        color: selected.length === 1 ? getComputedStyle(selected[0]).color : null,
        foreground: getComputedStyle(document.body).color,
      };
    })()`);
    assert.equal(sidebar.count, 1, 'Design navigation has one selected sidebar choice');
    assert.equal(sidebar.color, sidebar.foreground, 'selected sidebar choices use foreground rather than accent blue');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[aria-label="Icon tabs"] [aria-selected=true] svg')).color===getComputedStyle(document.body).color`),true,'selected icons inherit the bright foreground');
    await evaluate(`document.body.insertAdjacentHTML('beforeend','<div id="tab-style-search" class="nav-tabs xrb-tabs xrb-tabs-compact xrb-search-bar" data-xrb-tabs-search=""></div>')`);
    for(let i=0;i<40&&!await evaluate(`!!document.querySelector('#tab-style-search .xrb-tab-indicator')`);i++)await sleep(25);
    assert.equal(await evaluate(`document.querySelector('#tab-style-search .xrb-tab-indicator').getBoundingClientRect().height`),1,'search uses the same thin underline');
    assert.ok(await evaluate(`(async()=>{const list=document.getElementById('test-tabs-standard');for(const tab of list.querySelectorAll('[role=tab]'))tab.setAttribute('aria-selected',String(tab.dataset.tab==='second'));await new Promise(requestAnimationFrame);return list.querySelector('.xrb-tab-indicator').getAnimations().some(animation=>animation.playState==='running')})()`),'tabs without IDs still animate selection changes');
    await sleep(220);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.equal(await evaluate(`(async()=>{const list=document.getElementById('test-tabs-standard');for(const tab of list.querySelectorAll('[role=tab]'))tab.setAttribute('aria-selected',String(tab.dataset.tab==='first'));await new Promise(requestAnimationFrame);return list.querySelector('.xrb-tab-indicator').getAnimations().some(animation=>animation.playState==='running')})()`),false);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    const click=async(value:string)=>{const point=await evaluate(`(()=>{const button=document.querySelector('#test-tabs-standard [data-tab="${value}"]');button.scrollIntoView({block:'center'});const r=button.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});};
    const short=await evaluate(`document.getElementById('test-tabs-standard').closest('.xrb-card').getBoundingClientRect().height`);
    await click('second');
    const heights=await evaluate(`new Promise(resolve=>{const card=document.getElementById('test-tabs-standard').closest('.xrb-card'),start=performance.now(),heights=[];function sample(){heights.push(card.getBoundingClientRect().height);if(performance.now()-start<330)requestAnimationFrame(sample);else resolve(heights);}requestAnimationFrame(sample);})`);
    const tall=heights.at(-1);assert.ok(tall>short+100);assert.ok(heights.some((height:number)=>height>short+1&&height<tall-1),'native mouse tab switches animate the containing block');
    await click('first');await sleep(45);await click('second');await sleep(330);
    assert.deepEqual(await evaluate(`(()=>{const card=document.getElementById('test-tabs-standard').closest('.xrb-card');return[card.style.height,card.style.overflow,Math.round(card.getBoundingClientRect().height)]})()`),['','',Math.round(tall)],'rapid switches settle at natural height without stale clipping');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await click('first');await sleep(40);
    assert.equal(await evaluate(`Math.round(document.getElementById('test-tabs-standard').closest('.xrb-card').getBoundingClientRect().height)`),Math.round(short));
    await evaluate(`document.getElementById('example-icon-display').click()`);await sleep(30);
    assert.equal(await evaluate(`document.getElementById('example-icon-display-panel').hidden`),false);
    assert.equal(await evaluate(`document.getElementById('example-icon-setup-panel').hidden`),true);
  });
});
