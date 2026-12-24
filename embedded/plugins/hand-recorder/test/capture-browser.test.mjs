// Real plugin browser + server/storage through a synthetic published host. No provider/process is started.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createPanelExtension } from '../server.mjs';
import { openRecording } from '../input-reader.mjs';
import { pointer } from './mouse-capture.fixture.mjs';
const ready=!!process.env.XRB_TEST_BROWSER&&!!process.env.XRB_PLUGIN_API;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
test('synthetic published host: Record/Pause/Max/Saving, new selection and retired header fencing', {skip:!ready,timeout:60000},async t=>{
  const apiFile=process.env.XRB_PLUGIN_API,api=await import(pathToFileURL(apiFile).href),base=process.env.XRB_TEST_ROOT;
  if(!base)throw new Error('Tests require XRB_TEST_ROOT');await fs.mkdir(base,{recursive:true});const {temporaryDirectory}=await import(pathToFileURL(createRequire(apiFile).resolve('@xr-build/plugin-api/testing-temp')).href);const home=await temporaryDirectory(t,{prefix:'capture-browser'});
  const meta=JSON.parse(await fs.readFile(new URL('../xrb-plugin.json',import.meta.url),'utf8'));
  const config=await api.readUserPluginConfigState(home,'hand-recorder',meta.config);await api.writeUserPluginConfig(home,'hand-recorder',meta.config,{maxClipDurationSeconds:5},config.revision);
  let held=false,starts=0,stops=0;const listeners=new Set(),abort=new AbortController();
  const source={version:1,sourceId:'source',sourceEpoch:'source-epoch',observationEpoch:'observation-epoch',targetId:'app',sessionId:'session',owner:'workspace:example',provider:'native',providerVersion:'1',kind:'app',eligible:true,lastSequence:1,clockMapping:{offsetMs:0,uncertaintyMs:0}};
  let target={targetId:'app',targetEpoch:'run',sessionId:'session',headerId:'header',kind:'app',running:true,paused:false,changedAtMs:performance.now(),enabledKinds:['hands'],sources:[source]};
  const snapshot=()=>structuredClone({version:1,targets:[target]}),update=patch=>{target={...target,...patch,changedAtMs:performance.now()};for(const fn of listeners)fn(snapshot());};
  const mouseSource={sourceId:'digital',sourceEpoch:'digital-source',documentEpoch:'doc',runEpoch:'run',targetId:'app',surfaceId:'approved',captureReady:true,captureStage:'document-dispatch',supportedKinds:['mouse','keyboard'],documentGeneration:1,initialState:{known:false},documentClock:{offsetMs:0,uncertaintyMs:0},enabledKinds:['hands','mouse','keyboard'],available:true,reason:'',focused:true,lastSequence:0,clockMapping:{offsetMs:0,uncertaintyMs:0},control:{supported:true,known:true,paused:false,revision:0,commandId:null,appliedSequence:null}};
  let mouseDeliver=()=>{};
  const service=await createPanelExtension({version:1,workspace:home,pluginApi:apiFile,plugin:{id:'hand-recorder',meta},signal:abort.signal,capabilities:{
    inputCaptureTargetsV1:{version:1,snapshot,subscribe(fn){listeners.add(fn);fn(snapshot());return()=>listeners.delete(fn);}},
    inputActivityV1:{version:1,available:()=>!held,reserveCapture(){assert.equal(held,false);held=true;return{release(){held=false;}};}},
    deliveredAppInputV1:{version:1,observe(){const queue=[];let pending=null,closed=false;mouseDeliver=e=>{if(closed)return;if(pending){const resolve=pending;pending=null;resolve(e);}else queue.push(e);};return{startAfterSequence:mouseSource.lastSequence,read(){return queue.length?Promise.resolve(queue.shift()):closed?Promise.resolve(null):new Promise(resolve=>pending=resolve);},close(){closed=true;pending?.(null);pending=null;mouseDeliver=()=>{};}};}},
    rawHandPublicationsV1:{version:1,limits:{handles:8},observe(){let pending=null,closed=false;return{startAfterSequence:1,read(){return closed?Promise.resolve(null):new Promise(resolve=>pending=resolve);},close(){closed=true;pending?.(null);pending=null;}};}},
  }});
  const html=`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/recorder.css"><style>:root{--err:#b0261d;--err-soft:#fbe3e0;--muted:#777;--line:#aaa;--surface:#fff;--accent:#36c;--xrb-content-inline:12px}body{font-family:sans-serif}.xrb-run-control{display:flex;gap:8px;align-items:center}.xrb-run-status{min-width:80px}.xrb-extension-recording{color:var(--err)}#body{height:250px;overflow:auto}html[data-theme=dark]{--err:#ff8f85;--err-soft:#3b1b18;--surface:#181818;--muted:#aaa;color:#eee;background:#181818}</style><div class="xrb-run-control"><button id="pause">Pause</button><span id="slot"></span><span class="xrb-run-status">Ready</span></div><div id="toolbar"></div><div id="center"></div><div id="body"></div><input id="unrelated" aria-label="Unrelated panel input"><script type="module">
    import{mount}from'/browser.mjs';
    const root=new AbortController();let mounted,cleanup,scope;window.notices=[];window.historyStatus=[];window.confirmations=[];
    function install(id='header',active=true){scope=new AbortController();const signal=scope.signal;mounted={element:document.querySelector('#slot'),target:{id,active,generation:id},signal,setStatus(value){if(signal.aborted)return;const chip=document.querySelector('.xrb-run-status');chip.textContent=value?.text??'Ready';chip.classList.toggle('xrb-extension-recording',value?.tone==='recording');window.historyStatus.push(chip.textContent);}};cleanup=window.mountRun?.(mounted);}
    install();
    window.dispose=mount({signal:root.signal,consoleTabs:{register(){return{body:document.querySelector('#body'),toolbar:document.querySelector('#toolbar'),center:document.querySelector('#center'),dispose(){}};}},runControls:{register(fn){window.mountRun=fn;cleanup=fn(mounted);return()=>{scope.abort();cleanup?.();};}},ui:{iconSvg:()=>'',notify:n=>window.notices.push(n),confirm:async value=>{window.confirmations.push(value);return true;},mountNameEditor(element,options){const wrapper=document.createElement('span'),input=document.createElement('input'),cancel=document.createElement('button');input.value=options.value;input.dataset.renameInput='true';cancel.textContent='Cancel';cancel.dataset.renameCancel='true';cancel.onclick=event=>{event.stopPropagation();options.onCancel();};wrapper.append(input,cancel);element.replaceChildren(wrapper);return{dispose(){wrapper.remove();}};}},session:{closed:false,isUnavailable:()=>false,poll(fn,{interval,onError}){fn().catch(onError);const id=setInterval(()=>fn().catch(onError),interval);return()=>clearInterval(id);}},async request(action,options={}){const r=await fetch('/api/'+action,{method:options.method??'GET',body:options.body?JSON.stringify(options.body):undefined});const data=await r.json();if(!r.ok)throw new Error(data.error);if(action==='state')window.lastState=data;return data;}});
    window.replaceHeader=()=>{window.oldRecord=document.querySelector('.recorder-record');scope.abort();cleanup?.();document.querySelector('.xrb-run-status').textContent='Ready';install('new-header',false);};
    window.ready=true;
  </script>`;
  const server=http.createServer(async(req,res)=>{
    try{
      if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html);return;}
      if(['/browser.mjs','/recorder.css'].includes(req.url)){res.setHeader('content-type',req.url.endsWith('.mjs')?'text/javascript':'text/css');res.end(await fs.readFile(new URL('..'+req.url,import.meta.url)));return;}
      if(!req.url.startsWith('/api/')){res.writeHead(404);res.end();return;}
      let text='';for await(const chunk of req)text+=chunk;if(text.length>16384)throw new Error('Fixture body bound');const action=req.url.slice(5);if(action==='capture-start')starts++;if(action==='capture-stop')stops++;
      const result=await service.request(action,req.method,text?JSON.parse(text):null);res.setHeader('content-type','application/json');res.end(JSON.stringify(result));
    }catch(error){res.writeHead(error.status??500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const {withBrowser}=await import(pathToFileURL(createRequire(apiFile).resolve('@xr-build/plugin-api/testing')).href);
    await withBrowser(async({navigate,evaluate,send})=>{
      const wait=async expr=>{for(let i=0;i<300;i++){if(await evaluate(expr))return;await pause(40);}assert.fail('Timed out: '+expr);};
      await navigate(`http://127.0.0.1:${server.address().port}/`,'window.ready');await wait('!document.querySelector(".recorder-record").disabled');
      await evaluate('document.querySelector(".recorder-record").click();document.querySelector(".recorder-record").click()');await wait('document.querySelector(".xrb-run-status").textContent==="Recording"');assert.equal(starts,1);
      const active=(await service.request('state','GET')).capture.take;assert.equal(service.busy(),true);
      await assert.rejects(service.request('capture-stop','POST',{takeId:'stale-take'}),error=>error.status===409);assert.equal(service.busy(),true);
      await assert.rejects(service.request('rename','POST',{id:active.id,name:'Synthetic',revision:'x'}),error=>error.status===409&&/Finish/.test(error.message));
      assert.deepEqual(await evaluate('(()=>{const b=document.querySelector(".recorder-record");return[b.getAttribute("aria-pressed"),b.dataset.tooltip,document.querySelector(".recorder-in").hidden,document.querySelector(".recorder-out").hidden,document.querySelector(".recorder-play").disabled]})()'),['true','Record',true,true,true]);
      assert.equal(await evaluate('document.querySelector(".recorder-time").textContent.endsWith(" / 00:05")'),true);
      update({paused:true});await pause(350);const frozen=await evaluate('document.querySelector(".recorder-time").textContent');await pause(1200);assert.equal(await evaluate('document.querySelector(".recorder-time").textContent'),frozen);
      await send('Emulation.setDeviceMetricsOverride',{width:480,height:800,deviceScaleFactor:1,mobile:false});
      for(const [theme,color]of [['light','rgb(176, 38, 29)'],['dark','rgb(255, 143, 133)']]){
        await evaluate(`document.documentElement.dataset.theme='${theme}'`);
        assert.equal(await evaluate('getComputedStyle(document.querySelector(".recorder-record")).color'),color);
        assert.equal(await evaluate('document.querySelector(".hand-recorder-transport").getBoundingClientRect().right<=innerWidth'),true);
        assert.equal(await evaluate('document.querySelectorAll(".hand-recorder-transport").length'),1);
        await fs.writeFile(path.join(base,`recorder-capture-${theme}.png`),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
      }
      const current=await api.readUserPluginConfigState(home,'hand-recorder',meta.config);await api.writeUserPluginConfig(home,'hand-recorder',meta.config,{maxClipDurationSeconds:30},current.revision);
      await pause(350);assert.equal(await evaluate('document.querySelector(".recorder-time").textContent.endsWith(" / 00:05")'),true);
      update({paused:false});await evaluate('document.querySelector("#body").hidden=true;document.querySelector("#center").hidden=true');await wait('document.querySelectorAll(".recorder-row").length===1&&!document.querySelector(".recorder-record").disabled');
      await evaluate('document.querySelector("#body").hidden=false;document.querySelector("#center").hidden=false');
      assert.equal(held,false);assert.equal(await evaluate('document.querySelectorAll(".recorder-row[data-selected=true]").length'),1);assert.equal(await evaluate('window.notices.filter(n=>n.id==="hand-recorder-prefix").length'),1);
      const first=(await service.request('state','GET')).entries[0];assert.equal(first.duration,5);assert.deepEqual(first.kinds,['hands'],'panel mouse never becomes a Hands module track');
      const reader=await openRecording(path.join(home,'recordings',first.id+'.json'));assert.equal(reader.header.complete,false);assert.equal(reader.stats.events,0,'panel controls/typing are not raw hand input');await reader.close();
      await evaluate('document.querySelector("#unrelated").value="synthetic panel text";document.querySelector(".recorder-record").click()');await wait('document.querySelector(".xrb-run-status").textContent==="Recording"');
      await wait('document.querySelector(".recorder-time").textContent.endsWith(" / 00:30")');await evaluate('document.querySelector(".recorder-record").click()');await wait('document.querySelectorAll(".recorder-row").length===2&&!document.querySelector(".recorder-record").disabled');assert.equal(stops,1);
      assert.equal(await evaluate('window.historyStatus.includes("Saving")'),true);assert.equal(await evaluate('document.querySelectorAll(".recorder-row[data-selected=true]").length'),1);
      const saved=(await service.request('state','GET')).capture.latestSavedId;assert.equal(await evaluate('document.querySelector(".recorder-row[data-selected=true]").dataset.id'),saved);
      // Save while an existing clip's rename is open. Cancelling must not leave the old row
      // highlighted while the transport, range edits or Delete silently target the new clip.
      const existing=(await service.request('state','GET')).entries.find(e=>e.id===saved);
      await service.request('rename','POST',{id:existing.id,revision:existing.revision,name:'Existing A'});
      await wait('Array.from(document.querySelectorAll(".recorder-name")).some(e=>e.textContent==="Existing A")');
      await evaluate('document.querySelector(".recorder-record").click()');await wait('document.querySelector(".xrb-run-status").textContent==="Recording"');
      await evaluate(`document.querySelector('[data-id="${saved}"] .recorder-name').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));document.querySelector('.recorder-menu button').click()`);
      await wait('!!document.querySelector("[data-rename-input]")');await pause(1100);update({running:false});
      await wait('window.lastState?.capture?.saveSerial===3');assert.equal(await evaluate('!!document.querySelector("[data-rename-input]")'),true);
      const deferred=(await service.request('state','GET')).capture.latestSavedId;
      await evaluate('document.querySelector("[data-rename-cancel]").click()');
      await wait(`document.querySelector('.recorder-row[data-selected="true"]')?.dataset.id==='${deferred}'`);
      assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".recorder-name[aria-pressed=true]")).map(b=>b.closest("[data-id]").dataset.id)'),[deferred]);
      const entry=(await service.request('state','GET')).entries.find(e=>e.id===deferred);
      const seconds=Math.floor(entry.duration),durationText=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
      assert.equal(await evaluate('document.querySelector(".recorder-time").textContent'),`00:00 / ${durationText}`);
      assert.equal(await evaluate('Number(document.querySelector(".recorder-in").max)'),entry.duration);
      assert.ok(Math.abs(await evaluate('Number(document.querySelector(".recorder-out").value)')-entry.out)<.01,'Out projects the selected clip within the HTML range step');
      await evaluate(`const input=document.querySelector('.recorder-in');input.value='${entry.duration/4}';input.dispatchEvent(new Event('change'));`);
      await wait('!document.querySelector(".recorder-in").disabled');
      const ranged=(await service.request('state','GET')).entries;assert.ok(ranged.find(e=>e.id===deferred).in>0);assert.equal(ranged.find(e=>e.id===saved).in,existing.in);
      await evaluate(`document.querySelector('[data-id="${deferred}"] .recorder-delete').click()`);await wait('document.querySelectorAll(".recorder-row").length===2');
      assert.equal(await evaluate('window.confirmations.at(-1).message'),entry.name);
      const remaining=(await service.request('state','GET')).entries;assert.equal(remaining.some(e=>e.id===saved),true);assert.equal(remaining.some(e=>e.id===deferred),false);
      source.sessionId='run';update({running:true,sessionId:'run',enabledKinds:['hands','mouse','keyboard'],deliveredSources:[mouseSource]});
      await wait('!document.querySelector(".recorder-record").disabled');await evaluate('document.querySelector(".recorder-record").click()');await wait('document.querySelector(".xrb-run-status").textContent==="Recording"');
      await pause(30);mouseSource.lastSequence++;
      mouseDeliver({...mouseSource,kind:'publication',inputKind:'mouse',sequence:1,sourceSequence:1,sourceTimeMs:performance.now(),eventTimeMs:77,observedMs:performance.now(),arrivalMs:performance.now(),uncertaintyMs:0,data:pointer()});
      mouseSource.lastSequence++;mouseDeliver({...mouseSource,kind:'publication',inputKind:'keyboard',sequence:2,sourceSequence:1,data:{type:'text',text:'synthetic deferred text'}});
      await pause(100);await evaluate('document.querySelector(".recorder-record").click()');await wait('document.querySelectorAll(".recorder-row").length===3&&!document.querySelector(".recorder-record").disabled');
      const mixed=(await service.request('state','GET')).entries.find(e=>e.id!==first.id&&e.id!==saved);assert.deepEqual(mixed.kinds,['hands','mouse']);
      assert.equal(await evaluate('document.querySelector(".recorder-row[data-selected=true] .recorder-detail").textContent.includes("Hands · Mouse")'),true);
      assert.equal(await evaluate('document.querySelectorAll(".recorder-row[data-selected=true]").length'),1);assert.equal(await evaluate('document.querySelectorAll(".recorder-row .recorder-detail").length'),3);
      const mixedReader=await openRecording(path.join(home,'recordings',mixed.id+'.json'));assert.deepEqual(mixedReader.tracks.map(t=>t.kind),['hands','mouse']);assert.equal(mixedReader.stats.events,4);await mixedReader.close();
      await fs.writeFile(path.join(base,'recorder-mouse-tracks.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
      await evaluate('window.replaceHeader();window.oldRecord.click()');update({headerId:'new-header',targetEpoch:'new-run'});await pause(600);
      assert.equal(starts,4);assert.equal(await evaluate('document.querySelector(".xrb-run-status").textContent'),'Ready');assert.equal(await evaluate('document.querySelector(".recorder-record").disabled'),true);
    });
  }finally{await service.close();abort.abort();await new Promise(resolve=>server.close(resolve));}
});
