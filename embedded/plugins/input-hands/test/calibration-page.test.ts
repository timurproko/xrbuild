import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { panelFixture } from './panel-fixture.mjs';
import { withBrowser } from './browser-fixture.ts';
import { inputFixture } from '../samples/hand-tracking/test/calibration-helpers.ts';
import { plane } from '../samples/hand-tracking/test/reconstruction-helpers.ts';
import { fitSpatialCalibration, exportSpatialCalibration, importSpatialCalibration } from '../samples/hand-tracking/src/live/multiview/calibration.ts';
import { json } from '../samples/hand-tracking/src/live/recording/format.ts';

if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
function screenshots() { const root = process.env.XRB_TEST_ROOT; if (!root) throw new Error('Tests require XRB_TEST_ROOT'); return root; }
const freshRoot = `const old=document.getElementById('calibration-root'),root=old.cloneNode(true);for(const select of root.querySelectorAll('select')){const wrapper=select.closest('.xrb-select');if(wrapper)wrapper.replaceWith(select);delete select.dataset.xrbSelect;select.classList.remove('xrb-native-select');select.removeAttribute('tabindex');}old.replaceWith(root);`;
async function fixture(t: any, disabled: boolean, run: (base: string, root: string) => Promise<void>) {
  const root = await temporaryDirectory(t, { prefix: 'calibration-owner' });
  if (disabled) await fs.writeFile(path.join(root, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const panel = await panelFixture(root);
  try { await run(panel.base, root); } finally { await panel.close(); }
}
// Core route, exclusion, passive styling and minimum-camera integration remain in the core suite.
test('offline saved results, scalar/setup imports and export work with no bridge and preserve preferences', { skip: !process.env.XRB_TEST_BROWSER }, async t => {
  const result=await fitSpatialCalibration(inputFixture()),scalar=await exportSpatialCalibration(result).text();
  await fixture(t, false, async(base,root)=>{
    const preferences=path.join(root,'config/plugins/input-hands/preferences.json');await fs.mkdir(path.dirname(preferences),{recursive:true});
    const original=JSON.stringify({version:1,owner:'input-hands',values:{'handtracking.capture-preferences.v1':'{"keep":true}','handtracking.fusion-calibrations.v1':JSON.stringify({version:1,values:[scalar]})}});await fs.writeFile(preferences,original);
    const imported=path.join(root,'legacy-setup.json'),invalid=path.join(root,'invalid.json'),download=path.join(root,'downloads');await fs.mkdir(download);
    await fs.writeFile(imported,await json({format:'xrbuild-two-view-setup',version:1,privateEvaluationOnly:true,exposureSyncVerified:false,spatial:result,timing:null,options:{}}).text());await fs.writeFile(invalid,'{"format":"forged"}');
    await withBrowser(t, async browser=>{
      await browser.navigate(base+'/calibration/',"document.querySelector('#calibration-root')?.hidden === false");assert.equal(await browser.evaluate("document.getElementById('cal-connect').disabled"),true);
      await browser.evaluate("document.getElementById('cal-load').click()");
      for(let i=0;i<40;i++){if(await browser.evaluate("document.getElementById('cal-quality').textContent.includes('Spatial checks passed')"))break;await new Promise(r=>setTimeout(r,20));}
      assert.match(await browser.evaluate("document.getElementById('cal-result').textContent"),/fixture-camera-a.*640x480@30/);
      await browser.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:download});await browser.evaluate("document.getElementById('cal-export').click()");
      const exported=path.join(download,'hand-tracking-spatial-calibration.json');for(let i=0;i<40;i++){if(await fs.stat(exported).catch(()=>null))break;await new Promise(r=>setTimeout(r,20));}
      assert.equal((await importSpatialCalibration(new Blob([await fs.readFile(exported)]))).inputSha256,result.inputSha256);
      const doc=await browser.send('DOM.getDocument'),field=await browser.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#cal-import'});
      await browser.send('DOM.setFileInputFiles',{nodeId:field.nodeId,files:[imported]});
      for(let i=0;i<40;i++){if(await browser.evaluate("document.getElementById('cal-quality').textContent.includes('Spatial checks passed')"))break;await new Promise(r=>setTimeout(r,20));}
      assert.equal(await browser.evaluate("document.getElementById('cal-error').hidden"),true);
      await browser.send('DOM.setFileInputFiles',{nodeId:field.nodeId,files:[invalid]});for(let i=0;i<40;i++){if(await browser.evaluate("!document.getElementById('cal-error').hidden"))break;await new Promise(r=>setTimeout(r,20));}
      assert.match(await browser.evaluate("document.getElementById('cal-error').textContent"),/Unsupported calibration/);
      assert.equal(await fs.readFile(preferences,'utf8'),original);await assert.rejects(fs.stat(path.join(root,'config/hands/profile.json')),/ENOENT/);
    });
  });
});

test('marker UI shows progress and quality without inference, cancellation releases both ports', { skip: !process.env.XRB_TEST_BROWSER }, async t => {
  const sources = inputFixture().sources;
  await fixture(t, false, async base => withBrowser(t, async browser => {
    await browser.navigate(base + '/calibration/', "document.querySelector('#calibration-root')?.hidden === false");
    await browser.evaluate(`(async()=>{
      const {mountCalibration,calibrationRequest}=await import('/calibration/tools/calibration-browser.mjs');const {encodePacket,framePacket}=await import('/calibration/tools/src/live/rgbd/protocol.ts');
      ${freshRoot}const sources=${JSON.stringify(sources)},base=${JSON.stringify(plane().meta)};window.__now=1000;window.__ports={};window.__calls=[];
      window.__dispose=await mountCalibration(root,{capture:{available:true},now:()=>window.__now,request:async(url,options)=>{if(url!=='/api/calibration/capture')return calibrationRequest(url,options);window.__calls.push(JSON.parse(options.body));return{id:'fake',cameras:[{},{}]};},createCamera:(side,callbacks)=>window.__ports[side]={callbacks,async connect(){},async start(choice){window.__calls.push(choice);},async stop(){window.__calls.push({stop:side});},disconnect(){},snapshot(){return{devices:Object.values(sources).map(cal=>({...cal,supportsBaseline:true,profiles:[cal.color,cal.depth]}))};}},onController:c=>window.__controller=c});
      window.__frame=async(n,detected=true)=>{window.__now=1000+n*220;const depth=new Uint8Array(640*480*2),view=new DataView(depth.buffer);for(let i=0;i<640*480;i++)view.setUint16(i*2,1000,true);const meta=structuredClone(base);meta.sequence=n+1;for(const key of ['color','depth','alignedDepth']){meta[key].number=n+1;meta[key].timestampMs=1000+n*220;}meta.marker={version:1,family:'tag36h11',detector:'apriltag-3.4.5',colorFrame:n+1,detections:detected?[{id:42,hamming:0,margin:30,corners:[{x:290+n,y:210},{x:350+n,y:210},{x:350+n,y:270},{x:290+n,y:270}]}]:[]};for(const side of ['a','b'])await window.__ports[side].callbacks.frame({packet:framePacket(encodePacket(meta,new Uint8Array(640*480*3),depth,depth).buffer),calibration:sources[side],receivedPageMs:window.__now,pageOriginMs:100000});};
    })()`);
    await browser.evaluate("document.getElementById('cal-connect').click()");await new Promise(r=>setTimeout(r,30));
    await browser.evaluate("for(const [side,serial]of [['a','fixture-camera-a'],['b','fixture-camera-b']]){const s=document.getElementById('cal-camera-'+side);s.value=serial;s.dispatchEvent(new Event('change'));}document.getElementById('cal-method').value='marker';document.getElementById('cal-method').dispatchEvent(new Event('change'));");
    await browser.evaluate("document.getElementById('cal-start').click()");await new Promise(r=>setTimeout(r,30));
    await browser.evaluate('window.__frame(0,false)');assert.match(await browser.evaluate("document.getElementById('cal-capture-status').textContent"), /0\/12.*Place marker/);
    assert.equal(await browser.evaluate("document.getElementById('cal-stop').textContent"), 'Cancel');
    for(let n=0;n<12;n++)await browser.evaluate(`window.__frame(${n})`);
    assert.equal(await browser.evaluate('window.__controller.snapshot().result?.spatialQualified'),true);
    assert.match(await browser.evaluate("document.getElementById('cal-quality').textContent"),/Physical accuracy and timing unverified/);
    assert.equal(await browser.evaluate('window.__calls.filter(v=>v.handInference===false&&v.markers===true).length'),2);
    await browser.evaluate("document.getElementById('cal-save').click()");
    for(let i=0;i<40;i++){if(await browser.evaluate("document.getElementById('cal-quality').textContent.includes('Saved.')"))break;await new Promise(r=>setTimeout(r,20));}
    assert.match(await browser.evaluate("document.getElementById('cal-quality').textContent"),/Saved\./);
    const prefs=await fetch(base+'/api/calibration/preferences').then(r=>r.json());assert.equal(JSON.parse(prefs.values['handtracking.fusion-calibrations.v1']).values.length,1);
    const metrics=await browser.send('Page.getLayoutMetrics');const shot=await browser.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:metrics.cssContentSize.width,height:metrics.cssContentSize.height,scale:1}});await fs.writeFile(path.join(screenshots(),'calibration-marker-software.png'),Buffer.from(shot.data,'base64'));
    await browser.evaluate("document.getElementById('cal-stop').click()");await new Promise(r=>setTimeout(r,30));
    assert.equal(await browser.evaluate('window.__calls.filter(v=>v.stop).length'),2);
    await browser.evaluate('window.__dispose()');
  }));
});

test('manual UI completes fit and held-out probes using injected native ports only', { skip: !process.env.XRB_TEST_BROWSER }, async t => {
  const input = inputFixture({ rotationRowMajor: [1,0,0,0,1,0,0,0,1], translationMeters: { x:0,y:0,z:0 } });
  await fixture(t, false, async (base, root) => withBrowser(t, async browser => {
    await browser.navigate(base + '/calibration/', "document.querySelector('#calibration-root')?.hidden === false");
    await browser.evaluate(`(async () => {
      const {mountCalibration,calibrationRequest} = await import('/calibration/tools/calibration-browser.mjs');
      const {framePacket,encodePacket} = await import('/calibration/tools/src/live/rgbd/protocol.ts');
      ${freshRoot}
      const sources = ${JSON.stringify(input.sources)}, meta = ${JSON.stringify(plane().meta)};
      window.__ports = {}; window.__calls = []; window.__now = 1000;
      window.__dispose = await mountCalibration(root, {capture:{available:true}, now:()=>window.__now,
        request:async (url, options) => {if(url!=='/api/calibration/capture')return calibrationRequest(url,options);const value=JSON.parse(options.body); window.__calls.push(value); return value.action==='connect'?{id:'fake',cameras:[{},{}]}:{ok:true};},
        createCamera:(side,callbacks)=>window.__ports[side]={callbacks, async connect(){}, async start(choice){window.__calls.push(choice);}, async stop(){}, disconnect(){}, snapshot(){return {devices:Object.values(sources).map(cal=>({...cal,supportsBaseline:true,profiles:[cal.color,cal.depth]}))};}},
        onController:controller=>window.__controller=controller});
      window.__frame = async (side, raw) => {const depth=new Uint8Array(640*480*2);const view=new DataView(depth.buffer);for(let i=0;i<640*480;i++)view.setUint16(i*2,raw,true); await window.__ports[side].callbacks.frame({packet:framePacket(encodePacket(meta,new Uint8Array(640*480*3),depth,depth).buffer),calibration:sources[side],receivedPageMs:window.__now,pageOriginMs:100000});};
    })()`);
    await browser.evaluate("document.getElementById('cal-connect').click()");
    for (let i=0;i<30;i++) { if (await browser.evaluate("document.getElementById('cal-camera-a').options.length===3")) break; await new Promise(r=>setTimeout(r,20)); }
    await browser.evaluate(`for(const [side,serial] of [['a','fixture-camera-a'],['b','fixture-camera-b']]){const select=document.getElementById('cal-camera-'+side);select.value=serial;select.dispatchEvent(new Event('change'));}`);
    await browser.evaluate("document.getElementById('cal-start').click()");
    await new Promise(r=>setTimeout(r,30));
    assert.equal(await browser.evaluate('window.__controller.snapshot().phase'), 'running');
    for (const target of input.targets) {
      await browser.evaluate(`document.getElementById('cal-target-id').value=${JSON.stringify(target.id)};document.getElementById('cal-target-use').value=${JSON.stringify(target.use)};`);
      for (const side of ['a','b']) {
        await browser.evaluate(`window.__frame(${JSON.stringify(side)},${Math.round(target.a.point.z*1000)})`);
        await browser.evaluate(`{const canvas=document.getElementById('cal-preview-${side}'),rect=canvas.getBoundingClientRect();canvas.dispatchEvent(new MouseEvent('click',{clientX:rect.left+${target.a.pixel.x}*rect.width/640,clientY:rect.top+${target.a.pixel.y}*rect.height/480}));}`);
        await new Promise(r=>setTimeout(r,15));
      }
    }
    assert.equal(await browser.evaluate('window.__controller.snapshot().targets'), 9);
    await browser.evaluate("document.getElementById('cal-fixed').checked=true;document.getElementById('cal-description').value='Generated software targets, not physical acceptance';document.getElementById('cal-uncertainty').value='5';document.getElementById('cal-fit').click()");
    for(let i=0;i<30;i++){if(await browser.evaluate('!!window.__controller.snapshot().result'))break;await new Promise(r=>setTimeout(r,20));}
    assert.equal(await browser.evaluate('window.__controller.snapshot().result?.spatialQualified'), true);
    assert.match(await browser.evaluate("document.getElementById('cal-quality').textContent"), /Spatial checks passed.*Physical accuracy and timing unverified/);
    assert.equal(await browser.evaluate('window.__calls.some(value=>value.handInference===true||value.markers===true)'), false);
    await browser.evaluate("document.getElementById('cal-save').click()");
    for(let i=0;i<40;i++){if(await browser.evaluate("document.getElementById('cal-quality').textContent.includes('Saved.')"))break;await new Promise(r=>setTimeout(r,20));}
    assert.match(await browser.evaluate("document.getElementById('cal-quality').textContent"),/Saved\./);
    assert.equal(JSON.parse((await fetch(base+'/api/calibration/preferences').then(r=>r.json())).values['handtracking.fusion-calibrations.v1']).values.length,1);
    const metrics=await browser.send('Page.getLayoutMetrics');const shot=await browser.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:metrics.cssContentSize.width,height:metrics.cssContentSize.height,scale:1}});await fs.writeFile(path.join(screenshots(),'calibration-manual-software.png'),Buffer.from(shot.data,'base64'));
    await browser.evaluate("document.getElementById('cal-stop').click()"); await new Promise(r=>setTimeout(r,30));
    assert.equal(await browser.evaluate('window.__controller.snapshot().phase'), 'idle');
    await browser.evaluate('window.__dispose()'); await assert.rejects(fs.stat(path.join(root,'config/hands/profile.json')), /ENOENT/);
  }));
});
