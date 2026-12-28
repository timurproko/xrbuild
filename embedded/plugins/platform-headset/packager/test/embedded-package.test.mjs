import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {assetInventory} from '../src/apk-assets.mjs';
import {embedAssets,embeddedPort} from '../src/mobile-build.mjs';

test('captain request: embedded Headset packages inventory the built app and keep a stable origin', async t => {
 const {temporaryDirectory}=await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
 const kit=path.resolve(fileURLToPath(new URL('../../../../projects/core/ui-kit/',import.meta.url)));
 const content=await fs.readFile(path.join(kit,'index.html'));
 const digest=createHash('sha256').update(content).digest('hex');
 const root=await temporaryDirectory(t,{prefix:'headset-embedded'});
 await fs.mkdir(path.join(root,'app'));await fs.writeFile(path.join(root,'app/index.html'),content);
 const built={root,files:{'app/index.html':digest}},source={root:kit,files:{}};
 const entries=assetInventory({source,built});
 assert.equal(entries.get('assets/app/index.html').hash,digest);
 assert.equal(entries.get('assets/app/index.html').relative,'app/index.html');
 await embedAssets(path.join(root,'generated'),{source,built});
 assert.deepEqual(await fs.readFile(path.join(root,'generated/app/src/main/assets/app/index.html')),content);
 assert.equal(embeddedPort('com.xrbuild.embeddedcheck'),31723);
 assert.equal(embeddedPort('com.xrbuild.embeddedcheck'),31723,'versions do not affect the origin');
 assert.throws(()=>assetInventory({source,built:{root:kit,files:{}}}),/requires app\/index.html/);
});
