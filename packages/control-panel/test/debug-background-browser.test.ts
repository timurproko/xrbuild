import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('the diagnostic scene publishes real nonempty renderer counters without devices or project writes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-scene' });
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        globalThis.__errors=[];globalThis.__samples={};globalThis.__rendererCounts=[];globalThis.__captures=0;
        addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
        globalThis.__APP_HOST__={version:1,stereo:false,eye:{width:256,height:256},display:{},channel:{url:'ws://fixture.test'},hostNow:()=>performance.now()};
        globalThis.WebSocket=class {
          readyState=1; send(data){if(new DataView(data).getUint8(0)===106){const value=JSON.parse(new TextDecoder().decode(new Uint8Array(data,16)));if(value.op==='data'){__samples[value.topic]=value.values;if(value.topic==='core.renderer')__rendererCounts.push(value.values);}}}
          close(){this.readyState=3;this.onclose?.();}
          constructor(){setTimeout(()=>{this.onopen?.();const json=new TextEncoder().encode(JSON.stringify({op:'watched',topics:['core.frame','core.renderer']})),buffer=new Uint8Array(16+json.length);buffer[0]=9;buffer.set(json,16);this.onmessage?.({data:buffer.buffer});},0);}
        };
        if(navigator.mediaDevices)for(const method of ['getUserMedia','getDisplayMedia'])navigator.mediaDevices[method]=()=>{__captures++;throw Error('No capture permitted');};
      ` });
      await navigate(server.url + 'features/debug/debug-background/index.html', `!!document.querySelector('#scene')`);
      for (let i = 0; i < 225 && !await evaluate(`new Set(__rendererCounts.map(v=>v.calls)).size>=7 && __samples['core.frame']?.fps>0`); i++) await sleep(40);
      assert.deepEqual(await evaluate(`__errors`), []);
      const counters = await evaluate(`__samples['core.renderer']`);
      assert.ok(counters, 'real renderer counters arrive through the SDK publisher');
      const samples = await evaluate(`__rendererCounts`);
      assert.ok(new Set(samples.map((v: any) => v.calls)).size === 7, 'actual submitted draw calls vary over time');
      for (const sample of samples) {
        assert.ok(sample.calls >= 2 && sample.calls <= 8);
        const extra = sample.calls - 2;
        assert.equal(sample.triangles, 1548 + Math.ceil(extra / 2) * 12 + Math.floor(extra / 2) * 1536);
        assert.equal(sample.geometries, 2);
        assert.equal(sample.textures, 2, 'the authored color map and the r187 physical-material DFG lookup');
        assert.equal(sample.programs, 2);
      }
      assert.equal(await evaluate(`__captures`), 0);
      assert.equal(server.panel.jobs.list().length, 0);
      assert.deepEqual(await fs.readdir(workspace), []);
    });
  } finally { await server.close(); }
});
