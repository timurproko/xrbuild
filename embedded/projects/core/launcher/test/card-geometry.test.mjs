import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import configFactory from '../vite.config.js';

// The embedded workspace installs the same runtime and React dependencies the Launcher uses in its own build.
test('Launcher default geometry renders on its first component mount without destination navigation', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const { withBrowser } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const entry = path.join(root, 'test', 'card-geometry-probe.tsx').replaceAll(path.sep, '/');
  const config = configFactory();
  const [bundle] = await build({
    ...config, root, configFile: false, logLevel: 'silent',
    plugins: [...config.plugins, { name: 'launcher-card-probe', resolveId: id => id === entry ? entry : null, load: id => id === entry ? `
      import React from 'react';
      import * as THREE from 'three';
      import { mountApp } from '@app/runtime/react';
      import { LauncherCard } from '../src/index.ts';
      window.launches = 0;
      const mount = mountApp(document.body, <><hemisphereLight args={[0xffffff,0x444444,3]}/><LauncherCard
        entry={{title:'Sample app',description:'',launchUrl:new URL('/destination/',location.href).href,defaultIcon3d:true,defaultSphere:true,iconColor:'amber'}}
        index={0} x={0} launching={null} onLaunch={()=>window.launches++}/></>, {
        autoStart:false,camera:{position:[0,0,0.67]},runtime:{pointer:false,mapping:{mode:'world',center:new THREE.Vector3(),scale:1}}
      });
      await mount.ready;
      let sphere;
      mount.app.scene.traverse(o=>{if(o.geometry?.type==='SphereGeometry'&&o.parent?.name==='app-icon')sphere=o;});
      window.beforeDraw=!!sphere;
      let frames=0;
      const off=mount.app.onComponentFrame(()=>{if(++frames<3)return;window.result={icon:!!sphere,mesh:sphere?.isMesh,color:sphere?.material.color.getHexString(),calls:mount.app.renderer.info.render.calls};off();});
      window.addEventListener('pagehide',()=>void mount.dispose(),{once:true});
      mount.app.start();` : null }],
    define: { ...config.define, 'process.env.NODE_ENV': '"production"' },
    build: { write: false, target: 'es2022', lib: { entry, formats: ['es'], fileName: () => 'main.js' } },
  });
  let destinationRequests = 0;
  const outputs = new Map(bundle.output.map(output => [`/${output.fileName}`, output]));
  const server = http.createServer((req, res) => {
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><script type="module" src="/main.js"></script><body></body>'); return; }
    if (req.url === '/destination/') destinationRequests++;
    const output = outputs.get(req.url);
    if (!output) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', output.type === 'chunk' ? 'text/javascript' : 'application/octet-stream');
    res.end(output.type === 'chunk' ? output.code : output.source);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(url, '!!window.result');
      assert.equal(await evaluate('window.beforeDraw'), true);
      const { icon, mesh, color, calls } = await evaluate('window.result');
      assert.deepEqual({ icon, mesh, color }, { icon: true, mesh: true, color: 'd58a20' });
      assert.ok(calls > 0);
      assert.equal(await evaluate('location.href'), url);
      assert.equal(await evaluate('window.launches'), 0);
    });
    assert.equal(destinationRequests, 0);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
