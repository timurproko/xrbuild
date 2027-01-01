import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Reported: nobody could speak to Voice Assistant in a Browser run, because the page that frames an app on its dev server
// gave the frame no microphone and Chrome refused it before asking. An app declaring Voice Assistant now gets the wrapper's
// microphone=1 (launch-core) and may ask from its own origin; Chrome still asks the person, and an app without it is refused.
test('a Browser run lets a voice app ask for the microphone from its own origin and refuses another app', {
  skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000,
}, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'preview-microphone' });
  const panel = createServer({ repo, workspace, port: await freePort() });
  const origin = panel.url.replace(/\/$/, '');
  // The app on its own dev origin: it reports whether its frame's policy allows the microphone and the permission it sees and,
  // when asked, opens the microphone.
  const dev = http.createServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<script>
      addEventListener('message', async event => {
        if (event.source !== parent || event.origin !== ${JSON.stringify(origin)} || event.data?.type !== 'microphone-probe') return;
        const policy = (document.permissionsPolicy ?? document.featurePolicy)?.allowsFeature('microphone') ?? null;
        const reply = { type: 'microphone-probe-result', policy, permission: (await navigator.permissions.query({ name: 'microphone' })).state, opened: null };
        if (event.data.open) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            reply.opened = 'audio tracks: ' + stream.getAudioTracks().length; stream.getTracks().forEach(track => track.stop());
          } catch (error) { reply.opened = error.name; }
        }
        parent.postMessage(reply, event.origin);
      });
      parent.postMessage({ type: 'microphone-probe-ready' }, ${JSON.stringify(origin)});
    </script>`);
  });
  try {
    await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
    await new Promise<void>(resolve => dev.listen(0, '127.0.0.1', resolve));
    const devOrigin = `http://127.0.0.1:${(dev.address() as { port: number }).port}`;
    const wrapper = (microphone: boolean) => {
      const address = new URL('/pages/fullscreen-preview.html', origin);
      for (const [key, value] of Object.entries({ route: '/preview/voice/', token: 'microphone-token', session: 'microphone-session' })) address.searchParams.set(key, value);
      if (microphone) address.searchParams.set('microphone', '1');
      address.hash = `${devOrigin}/app/`;
      return address.href;
    };
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('message',event=>{if(event.origin===${JSON.stringify(devOrigin)}&&event.data?.type==='microphone-probe-ready')window.probeReady=true;});` });
      const probe = (open: boolean) => evaluate(`new Promise(resolve=>{const frame=document.querySelector('#preview');
        const on=event=>{if(event.source!==frame.contentWindow||event.data?.type!=='microphone-probe-result')return;removeEventListener('message',on);resolve({policy:event.data.policy,permission:event.data.permission,opened:event.data.opened});};
        addEventListener('message',on);frame.contentWindow.postMessage({type:'microphone-probe',open:${open}},${JSON.stringify(devOrigin)});})`);

      await navigate(wrapper(true), '!!window.probeReady');
      assert.equal(await evaluate(`document.querySelector('#preview').allow`), `fullscreen; xr-spatial-tracking; microphone ${devOrigin}`);
      assert.deepEqual(await probe(false), { policy: true, permission: 'prompt', opened: null }, 'a voice app may ask, and the browser asks the person');
      // The person's Allow in Chrome's question, which Chrome keys to the page the person sees.
      await send('Browser.grantPermissions', { origin, permissions: ['audioCapture'] });
      assert.deepEqual(await probe(true), { policy: true, permission: 'granted', opened: 'audio tracks: 1' }, 'the voice app hears the fake microphone');

      await navigate(wrapper(false), '!!window.probeReady');
      assert.equal(await evaluate(`document.querySelector('#preview').allow`), 'fullscreen; xr-spatial-tracking');
      // Its permission query reports the panel's grant; its frame's policy is what refuses it.
      const other = await probe(true);
      assert.deepEqual({ policy: other.policy, opened: other.opened }, { policy: false, opened: 'NotAllowedError' }, 'an app that does not declare Voice Assistant is refused, even after the person allowed another');
    }, { fakeMicrophone: true });
  } finally {
    await new Promise<void>(resolve => dev.close(() => resolve()));
    await panel.close();
  }
});
