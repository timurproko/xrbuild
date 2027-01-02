// Intent: Browser screenshots (XR2-766 plan, built in XR2-785) are taken through the preview browser's own debugging
// pipe, with no listening port. A fake browser answers the way Chromium's pipe does: JSON messages ending in a NUL byte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { CdpPipe } from '../src/cdp-pipe.ts';

function browser(handler: (message: any) => object | null) {
  const toBrowser = new PassThrough(), fromBrowser = new PassThrough(), seen: any[] = [];
  let buffered = '';
  toBrowser.on('data', chunk => {
    buffered += chunk.toString();
    for (let end = buffered.indexOf('\0'); end >= 0; end = buffered.indexOf('\0')) {
      const message = JSON.parse(buffered.slice(0, end)); buffered = buffered.slice(end + 1); seen.push(message);
      const answer = handler(message);
      if (answer) fromBrowser.write(JSON.stringify({ id: message.id, ...answer }) + '\0');
    }
  });
  return { pipe: new CdpPipe(toBrowser, fromBrowser), seen };
}

test('the page picture is the first real page, attached flat and detached afterwards', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const answers: Record<string, object> = {
    'Target.getTargets': { result: { targetInfos: [{ targetId: 'blank', type: 'page', url: 'about:blank' }, { targetId: 'worker', type: 'service_worker', url: 'http://app/sw.js' }, { targetId: 'page-1', type: 'page', url: 'http://127.0.0.1:5173/' }] } },
    'Target.attachToTarget': { result: { sessionId: 'session-1' } },
    'Page.captureScreenshot': { result: { data: png.toString('base64') } },
    'Target.detachFromTarget': { result: {} },
  };
  const { pipe, seen } = browser(message => answers[message.method] ?? { error: { message: 'unexpected' } });
  assert.deepEqual(await pipe.capturePage(), png);
  assert.deepEqual(seen.map(m => m.method), ['Target.getTargets', 'Target.attachToTarget', 'Page.captureScreenshot', 'Target.detachFromTarget']);
  assert.deepEqual(seen[1].params, { targetId: 'page-1', flatten: true });
  assert.equal(seen[2].sessionId, 'session-1');
});

test('a browser with no app page open says so', async () => {
  const { pipe } = browser(() => ({ result: { targetInfos: [{ targetId: 'blank', type: 'page', url: 'about:blank' }] } }));
  await assert.rejects(pipe.capturePage(), /no app page/);
});

test('an answer split across two reads still reaches its caller, and a refusal rejects', async () => {
  const toBrowser = new PassThrough(), fromBrowser = new PassThrough();
  const pipe = new CdpPipe(toBrowser, fromBrowser);
  const ok = pipe.send('A');
  fromBrowser.write('{"id":1,"res'); fromBrowser.write('ult":{"fine":true}}\0');
  assert.deepEqual(await ok, { fine: true });
  const refused = pipe.send('B');
  fromBrowser.write('{"id":2,"error":{"message":"Not allowed"}}\0');
  await assert.rejects(refused, /Not allowed/);
});

test('a browser that goes away fails the waiting request and every later one', async () => {
  const toBrowser = new PassThrough(), fromBrowser = new PassThrough();
  const pipe = new CdpPipe(toBrowser, fromBrowser);
  const waiting = pipe.send('A');
  fromBrowser.destroy();
  await assert.rejects(waiting, /closed its debugging pipe/);
  await assert.rejects(pipe.send('B'), /closed its debugging pipe/);
});

test('a silent browser times the request out', async () => {
  const { pipe } = browser(() => null);
  await assert.rejects(pipe.send('A', {}, undefined, 20), /did not answer A/);
});

test('events keep their session and stop reaching an unsubscribed listener', async () => {
  const toBrowser = new PassThrough(), fromBrowser = new PassThrough();
  const pipe = new CdpPipe(toBrowser, fromBrowser), events: unknown[] = [];
  const unsubscribe = pipe.onEvent(event => events.push(event));
  fromBrowser.write('{"method":"Page.screencastFrame","sessionId":"owned","params":{"sessionId":3}}\0');
  unsubscribe();
  fromBrowser.write('{"method":"Page.screencastFrame","sessionId":"other","params":{"sessionId":4}}\0');
  assert.deepEqual(events, [{ method: 'Page.screencastFrame', sessionId: 'owned', params: { sessionId: 3 } }]);
});
