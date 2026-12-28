// Source: the request that Screenshots work in any browser a preview runs in, and say what to do when a capture fails. A
// Firefox-based browser has no debugging pipe, so the panel reaches it through WebDriver BiDi. The answers below are the
// shapes a real Firefox 162 preview sent.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { BIDI_SERVER_FILE, openBidiSession } from '../src/webdriver-bidi.ts';

// A 1 x 1 PNG, as captureScreenshot sends it: base64 in result.data.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SESSION = { sessionId: 'd5195cf2-6f0b-4b8e-9a4e-1f2c3d4e5f60', capabilities: { acceptInsecureCerts: false, browserName: 'firefox', browserVersion: '162.0.2',
  platformName: 'windows', setWindowRect: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0' } };
const TREE = { contexts: [
  { children: null, clientWindow: 'b1c2', context: '1a2b3c4d-0000-4000-8000-000000000001', originalOpener: null, parent: null, url: 'about:blank', userContext: 'default' },
  { children: null, clientWindow: 'b1c2', context: '7b44de46-0000-4000-8000-000000000002', originalOpener: null, parent: null, url: 'http://127.0.0.1:59297/', userContext: 'default' },
] };

type Sent = { id: number; method: string; params: Record<string, unknown> };
type Answer = { type: 'success'; result: object } | { type: 'error'; error: string; message: string } | 'silent';

/** A stand-in for a Firefox-based browser's BiDi socket: it answers each command the way `answer` says. */
function browser(answer: (sent: Sent) => Answer) {
  const sockets: FakeSocket[] = [];
  class FakeSocket {
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    sent: Sent[] = [];
    closed = false;
    readonly url: string;
    constructor(url: string) { this.url = url; sockets.push(this); queueMicrotask(() => this.onopen?.()); }
    send(text: string) {
      const sent = JSON.parse(text) as Sent;
      this.sent.push(sent);
      const reply = answer(sent);
      if (reply !== 'silent') queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id: sent.id, ...reply }) }));
    }
    close() { this.closed = true; }
  }
  return { Socket: FakeSocket as unknown as typeof WebSocket, sockets };
}

const firefox162 = (sent: Sent): Answer =>
  sent.method === 'session.new' ? { type: 'success', result: SESSION }
    : sent.method === 'browsingContext.getTree' ? { type: 'success', result: TREE }
      : { type: 'success', result: { data: PNG_BASE64 } };

const listen = (profile: string, after = 0) => new Promise<void>(resolve => setTimeout(() => {
  void fs.writeFile(path.join(profile, BIDI_SERVER_FILE), JSON.stringify({ ws_host: '127.0.0.1', ws_port: 59297 })).then(resolve);
}, after));

test('a Firefox-based preview is captured through its BiDi port once the browser writes it to the profile', async t => {
  const profile = await temporaryDirectory(t, { prefix: 'ff-bidi' });
  const { Socket, sockets } = browser(firefox162);
  const listening = listen(profile, 150);
  const session = await openBidiSession(profile, { ended: () => false, pollMs: 20, Socket });
  await listening;
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].url, 'ws://127.0.0.1:59297/session');

  const first = await session.capturePage();
  const second = await session.capturePage();
  assert.deepEqual(first, Buffer.from(PNG_BASE64, 'base64'));
  assert.deepEqual(second, first);
  assert.deepEqual(sockets[0].sent.map(({ method, params }) => [method, params]), [
    ['session.new', { capabilities: {} }],
    ['browsingContext.getTree', { maxDepth: 0 }],
    ['browsingContext.captureScreenshot', { context: '7b44de46-0000-4000-8000-000000000002' }],
    ['browsingContext.getTree', { maxDepth: 0 }],
    ['browsingContext.captureScreenshot', { context: '7b44de46-0000-4000-8000-000000000002' }],
  ], 'One session serves every capture, and each picture is of the app page, not the blank tab');
  session.close();
  assert.equal(sockets[0].closed, true);
});

test('a Firefox-based preview that cannot be captured says why and what to do', async t => {
  const again = 'Stop the preview and start it again.';

  const silent = await temporaryDirectory(t, { prefix: 'ff-bidi' });
  await assert.rejects(openBidiSession(silent, { ended: () => false, timeoutMs: 2000, pollMs: 50, Socket: browser(firefox162).Socket }),
    { message: `The browser did not open its screenshot connection: it was not listening after 2 seconds. ${again}` });

  const closed = await temporaryDirectory(t, { prefix: 'ff-bidi' });
  await assert.rejects(openBidiSession(closed, { ended: () => true, Socket: browser(firefox162).Socket }),
    { message: `The browser did not open its screenshot connection: it closed first. ${again}` });

  // The browser allows one BiDi session: a preview another program already drives refuses the panel's.
  const held = await temporaryDirectory(t, { prefix: 'ff-bidi' });
  await listen(held);
  const refusing = browser(() => ({ type: 'error', error: 'session not created', message: 'Maximum number of active sessions' }));
  await assert.rejects(openBidiSession(held, { ended: () => false, Socket: refusing.Socket }),
    { message: `The browser did not open its screenshot connection: another program already holds its remote session. ${again}` });
  assert.equal(refusing.sockets[0].closed, true);

  // The browser closing in the middle of a capture ends the capture instead of leaving the camera waiting.
  const closing = browser(sent => sent.method === 'session.new' ? { type: 'success', result: SESSION } : 'silent');
  const session = await openBidiSession(held, { ended: () => false, Socket: closing.Socket });
  const capture = session.capturePage();
  closing.sockets[0].onclose?.();
  await assert.rejects(capture, { message: 'The browser closed its screenshot connection' });
});
