import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { bindPreview } from '../src/browser-video.ts';

test('the launcher retains the target it creates rather than selecting another page', async () => {
  const toBrowser = new PassThrough(), fromBrowser = new PassThrough(), calls: any[] = [];
  let pending = '';
  toBrowser.on('data', chunk => {
    pending += chunk.toString();
    for (let at = pending.indexOf('\0'); at >= 0; at = pending.indexOf('\0')) {
      const message = JSON.parse(pending.slice(0, at)); pending = pending.slice(at + 1); calls.push(message);
      const result = message.method === 'Target.getTargets' ? { targetInfos: [{ targetId: 'initial', type: 'page', url: 'about:blank' }] }
        : message.method === 'Target.createTarget' ? { targetId: 'owned' }
        : message.method === 'Target.attachToTarget' ? { sessionId: 'owned-session' } : {};
      fromBrowser.write(JSON.stringify({ id: message.id, result }) + '\0');
    }
  });
  const preview = await bindPreview(toBrowser, fromBrowser, 'http://127.0.0.1:1234/app');
  assert.equal(preview.targetId, 'owned');
  assert.equal(preview.sessionId, 'owned-session');
  assert.equal(calls.find(c => c.method === 'Target.createTarget').params.url, 'http://127.0.0.1:1234/app');
  assert.equal(calls.find(c => c.method === 'Target.attachToTarget').params.targetId, 'owned');
  assert.equal(calls.find(c => c.method === 'Target.closeTarget').params.targetId, 'initial');
});
