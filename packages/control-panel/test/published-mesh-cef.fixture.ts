// Explicit native lane: actual CEF, fixture-pinned HTTPS, no browser policy bypass.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import { createHash, X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { publishedMeshAdmission } from '../src/published-mesh-admission.ts';

const exec = promisify(execFile);
const runtime = process.env.XRB_TEST_PUBLISHED_HOST;
const enabled = process.platform === 'win32' && !!runtime;
test('real CEF isolates published mesh to the admitted top-frame context and retires navigation', { skip: !enabled, timeout: 180000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'published-cef-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const key = path.join(root, 'key.pem'), cert = path.join(root, 'cert.pem');
  const openssl = process.env.XRB_TEST_OPENSSL ?? (process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Git/usr/bin/openssl.exe') : 'openssl');
  await exec(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1']);
  const certificate = await fs.readFile(cert), pin = createHash('sha256').update(new X509Certificate(certificate).raw).digest('hex');
  let origin = '';
  const script = `
    const wait = ms => new Promise(r=>setTimeout(r,ms));
    const host=globalThis.__APP_HOST__;
    if(location.pathname==='/child/') {
      let refused=false; try {parent.__APP_HOST__.meshRequest('/frame','{"epoch":"fixture"}',()=>{});} catch {refused=true;}
      parent.postMessage({child:refused},'*');
    } else if(location.pathname==='/apps/surface/') { (async()=>{
      if(!host?.meshRequest) throw Error('missing bridge');
      const response=await new Promise(r=>host.meshRequest('/connect','{"epoch":"fixture"}',r));
      if(response.status!==200) throw Error('admission failed');
      const child=await new Promise(resolve=>{addEventListener('message',e=>{if(e.data.child!==undefined)resolve(e.data.child)},{once:true});const f=document.createElement('iframe');f.src='/child/';document.body.append(f)});
      if(!child) throw Error('borrowed bridge accepted');
      history.pushState({},'', '/other/'); await wait(100);
      if(host.meshActive()) throw Error('navigation kept admission');
      history.pushState({},'', '/apps/surface/'); await wait(100);
      if(host.meshActive()) throw Error('route return revived admission');
      console.log('DONE admitted-frame-and-revocation');
    })().catch(e=>console.log('DONE FAILURE '+e.message));
    } else { console.log('DONE '+(host?.meshRequest?'FAILURE foreign bridge':'foreign-denied')); }
  `;
  const server = https.createServer({ key: await fs.readFile(key), cert: certificate }, (req, res) => {
    if (req.url === '/redirect/') { res.writeHead(302, { location: '/other/' }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>Published hand fixture</title><script>${script}</script>`);
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); });
  origin = `https://localhost:${(server.address() as any).port}`;
  const policy = publishedMeshAdmission(origin + '/apps/surface/', { publisher: 'fixture', id: 'surface' });
  const policyFile = path.join(root, 'policy.json'); await fs.writeFile(policyFile, JSON.stringify(policy));
  for (const [name, url, expected, exchanges] of [
    ['admitted', policy.url, 'admitted-frame-and-revocation', 1],
    ['same-origin-other-app', origin + '/other/', 'foreign-denied', 0],
    ['redirect', origin + '/redirect/', 'foreign-denied', 0],
  ] as const) {
    const { stdout, stderr } = await exec(path.join(runtime!, 'mesh-page-tests.exe'), [url, policyFile, pin, path.join(root, `cache-${name}`)], { timeout: 35000, maxBuffer: 1024 * 1024 });
    t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
    assert.ok(!stdout.includes('FAILURE'), stdout); assert.ok(stdout.includes(`DONE ${expected}`), stdout);
    assert.ok(stdout.includes(`EXCHANGES ${exchanges}`), stdout);
  }
});
