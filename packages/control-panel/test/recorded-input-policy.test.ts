import test from 'node:test';
import assert from 'node:assert/strict';
import { appLaunchUrl, appResumeUrl } from '@app/runtime/core';
import { compatibleLaunchUrl } from '../src/launch-aliases.ts';
import { nativeInputDocumentPolicy, nativeInputKinds } from '../src/recorded-input-policy.ts';
import { RecordedInputBroker } from '../src/recorded-input.ts';
const origin = 'http://127.0.0.1:5180';
const root = { url: compatibleLaunchUrl('https://app.local/index.html?app-hand=off&app-mouse=1&app-panel=http%3A%2F%2F127.0.0.1%3A5180%2F&app-project=root').href,
  appId: 'root', surfaceId: 'native-main', label: 'Core root', enabledKinds: ['mouse', 'keyboard'] };
const children = [{ prefix: '/preview/child/', generations: true, appId: 'child', label: 'Core child', enabledKinds: ['hands'] }, { prefix: '/preview/other/', generations: false, appId: 'other', label: 'Other child', enabledKinds: ['keyboard'] }];
const child = () => appLaunchUrl(`${origin}/preview/child/@r-Abc123/index.html`, { returnUrl: root.url });

test('native policy uses generic effective enabled inputs, not handInput eligibility or codecs', () => {
  assert.deepEqual(nativeInputKinds(['mouse', 'keyboard'], false), ['mouse', 'keyboard']);
  assert.deepEqual(nativeInputKinds(['hand']), ['hands']); assert.deepEqual(nativeInputKinds(['none']), []);
  assert.deepEqual(nativeInputKinds(['mouse', 'provider'], true), ['mouse', 'hands']);
});
test('exact owned root and bounded return variants retain frozen policy', () => {
  for (const url of [root.url, appResumeUrl(root.url, 'orthographic'), `${root.url}#app-section`]) assert.deepEqual(nativeInputDocumentPolicy(url, root, origin, children), { ...root, url });
  const changed = new URL(root.url); changed.searchParams.set('app-mouse', '0'); assert.equal(nativeInputDocumentPolicy(changed.href, root, origin, children), null);
});
test('approved child identity and enabled kinds come from core catalog, never page labels/input flags', () => {
  const url = new URL(child()); url.searchParams.set('app-project', 'forged'); url.searchParams.set('app-mouse', '1'); url.searchParams.set('app-hand', 'native');
  const p = nativeInputDocumentPolicy(url.href, root, origin, children)!;
  assert.equal(p.appId, 'child'); assert.equal(p.label, 'Core child'); assert.deepEqual(p.enabledKinds, ['hands']);
  const broker = new RecordedInputBroker(); assert.deepEqual(broker.targets().targets, [], 'pure URL policy is not native authority/registration'); void broker.close();
});
test('current root is required across nested and resumed child handoffs', () => {
  const nested = appLaunchUrl(`${origin}/preview/other/index.html`, { returnUrl: child() });
  assert.equal(nativeInputDocumentPolicy(nested, root, origin, children)?.appId, 'other');
  const resumed = appResumeUrl(child(), 'perspective'); assert.equal(nativeInputDocumentPolicy(resumed, root, origin, children)?.appId, 'child');
  const forged = new URL(child()); forged.searchParams.set('app-native-root', 'https://app.local/index.html?app-project=foreign');
  assert.equal(nativeInputDocumentPolicy(forged.href, root, origin, children), null);
});
test('foreign origins, arbitrary files, malformed generations and unscoped previews cannot authorize a child', () => {
  for (const value of [`${origin}/preview/child/`, child().replace('@r-Abc123', '@r-wrong'), child().replace('index.html', 'arbitrary.html'), child().replace('127.0.0.1:5180', '127.0.0.1:5181'), child().replace('/preview/child/', '/preview/unknown/'), child().replace('/preview/child/', '/preview/child-extra/')]) assert.equal(nativeInputDocumentPolicy(value, root, origin, children), null);
  const ordinary = new URL(child()); ordinary.searchParams.delete('app-launch'); ordinary.searchParams.delete('xrb-launch');
  assert.equal(nativeInputDocumentPolicy(ordinary.href, root, origin, children), null);
});
