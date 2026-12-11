import assert from 'node:assert/strict';import {test} from 'node:test';import fs from 'node:fs/promises';import path from 'node:path';
import {hasXrStartPolicy,xrStartPolicyDocument,checkPublishedXrStartPolicy} from '../src/xr-start-policy.ts';
test('publication capability is stamped only for current emitted runtime or explicit app declaration',async t=>{
 const base=process.env.XRB_TEST_ROOT??path.resolve('.artifacts');await fs.mkdir(base,{recursive:true});const root=await fs.mkdtemp(path.join(base,'xr-policy-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const old='<html><head></head><body></body></html>';
 await fs.writeFile(path.join(root,'app.js'),'navigator.xr?.requestSession("immersive-vr");');
 assert.equal(await xrStartPolicyDocument(old,root,['app.js']),old,'old JS is not falsely marked by new staging');
 await fs.writeFile(path.join(root,'app.js'),'Object.assign(globalThis,{__APP_XR_START_POLICY__:1});');
 const stamped=await xrStartPolicyDocument(old,root,['app.js']);assert.ok(hasXrStartPolicy(stamped));assert.equal(await xrStartPolicyDocument(stamped,root,[]),stamped);
 assert.equal(hasXrStartPolicy('<meta name="app-xr-start-policy" content="0">'),false);
 assert.ok(hasXrStartPolicy('<meta content="1" name="app-xr-start-policy">'));
});
test('online admission requires updated page policy without freezing a preset into publication',async()=>{
 let requests=0;const good:typeof fetch=async input=>{requests++;assert.equal(input,'https://example.test/apps/demo/');return new Response('<meta name="app-xr-start-policy" content="1">');};
 await checkPublishedXrStartPolicy('https://example.test/apps/demo/',good);await checkPublishedXrStartPolicy('https://example.test/apps/demo/',good);assert.equal(requests,2);
 const old:typeof fetch=async()=>new Response('<html>old runtime</html>');await assert.rejects(checkPublishedXrStartPolicy('https://example.test/apps/demo/',old),/rebuild and republish/);
 await assert.rejects(checkPublishedXrStartPolicy('http://example.test/',good),/republish/);
 const huge:typeof fetch=async()=>new Response('x'.repeat(2*1024*1024+1));await assert.rejects(checkPublishedXrStartPolicy('https://example.test/',huge),/republish/);
 const redirected:typeof fetch=async()=>{const r=new Response('<meta name="app-xr-start-policy" content="1">');Object.defineProperty(r,'url',{value:'https://foreign.test/'});return r;};await assert.rejects(checkPublishedXrStartPolicy('https://example.test/',redirected),/republish/);
});
