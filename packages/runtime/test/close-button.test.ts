import assert from 'node:assert/strict';
import test from 'node:test';
import { closeButtonAvailable, closeButtonLaunchParameters, closeButtonWanted, shellDocument } from '../src/close-button.ts';
import type { HostInfo } from '../src/host.ts';

const page = 'https://app.local/index.html';

test('the close X is off by default; a launch choice wins over the built page, which wins over the app option', () => {
  assert.equal(closeButtonWanted(undefined, page, undefined), false);
  assert.equal(closeButtonWanted(true, page, undefined), true, 'the app option');
  assert.equal(closeButtonWanted(true, page, { closeButton: false }), false, 'the built page wins');
  assert.equal(closeButtonWanted(false, page, { closeButton: true }), true);
  assert.equal(closeButtonWanted(false, `${page}?app-close-button=1`, { closeButton: false }), true, 'the run choice wins');
  assert.equal(closeButtonWanted(true, `${page}?app-close-button=0`, { closeButton: true }), false);
  assert.equal(closeButtonWanted(false, `${page}?xrb-close-button=1`, undefined), true, 'the historical namespace is read too');
  assert.equal(closeButtonWanted(false, `${page}?app-close-button=yes`, undefined), false, 'anything else is ignored');
  assert.deepEqual(closeButtonLaunchParameters(undefined), []);
  assert.deepEqual(closeButtonLaunchParameters(true), [['app-close-button', '1']]);
  assert.deepEqual(closeButtonLaunchParameters(false), [['app-close-button', '0']]);
});

test('the close X shows only where closing works: a fullscreen native host with a close request', () => {
  const host = (fields: Partial<HostInfo>) => fields as HostInfo;
  assert.equal(closeButtonAvailable(null), false, 'a browser page cannot close its tab');
  assert.equal(closeButtonAvailable(host({ fullscreen: false, requestClose() {} })), false, 'a window keeps its own close button');
  assert.equal(closeButtonAvailable(host({ fullscreen: true })), false, 'an older host without the close request');
  assert.equal(closeButtonAvailable(host({ fullscreen: true, requestClose() {} })), true);
});

test('a built page carries the app setting once, replaced on a rebuild and left out when unset', () => {
  const html = '<!doctype html><html><head><title>A</title></head><body></body></html>';
  const on = shellDocument(html, { closeButton: true });
  assert.match(on, /<head><!--app-shell--><script>globalThis\.__APP_SHELL__=\{"closeButton":true\};<\/script><!--\/app-shell--><title>/);
  const off = shellDocument(on, { closeButton: false });
  assert.equal(off.match(/__APP_SHELL__/g)?.length, 1);
  assert.match(off, /"closeButton":false/);
  assert.equal(shellDocument(on, undefined), html);
});

test('pressing the close X runs its close action once, after the cover, instead of returning to a launcher', async () => {
  const { ReturnControl } = await import('../src/return-control.ts');
  const removed: unknown[] = [];
  const interaction = { add: (target: unknown) => target, remove: (target: unknown) => removed.push(target) } as never;
  let closes = 0;
  const control = new ReturnControl(null, interaction, { onActivate: () => { closes++; } });
  control.leave(); control.leave();
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(closes, 1, 'one close, however often it is pressed');
  control.dispose();
  assert.equal(removed.length, 1);
});
