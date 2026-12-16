import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { appSettingDeclarationErrors, appSettingValueErrors, appSettingsDocument, appSettingsLaunchParameters, connectAppSettings, type AppSetting } from '../src/index.ts';

const declaration = [
  { id: 'palette', label: 'Palette', type: 'enum', choices: [{ id: 'warm', label: 'Warm' }, { id: 'cool', label: 'Cool' }], default: 'warm' },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
  { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 1, step: 0.1, default: 0.5 },
] as const satisfies readonly AppSetting[];
const nativeUrl = 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5180&app-project=demo&app-hand-profile-run=current';

test('validates bounded declarations and typed override maps without coercion', () => {
  assert.deepEqual(appSettingDeclarationErrors(undefined), []);
  assert.deepEqual(appSettingDeclarationErrors([]), []);
  assert.deepEqual(appSettingDeclarationErrors(declaration), []);
  assert.deepEqual(appSettingValueErrors(declaration, { palette: 'cool', music: false, volume: 0.3 }), []);
  assert.deepEqual(appSettingValueErrors(declaration, { palette: 'bright', music: 'false', volume: 0.35, other: true }).map(x => x.field),
    ['appSettingValues.palette', 'appSettingValues.music', 'appSettingValues.volume', 'appSettingValues.other']);
  assert.equal(appSettingValueErrors(declaration, { volume: Infinity }).length, 1);
  assert.equal(appSettingValueErrors(declaration, JSON.parse('{"__proto__":true}')).length, 1);
  for (const bad of [null, {}, Array(17).fill(declaration[0]), [declaration[0], declaration[0]],
    [{ ...declaration[0], id: 'constructor' }], [{ ...declaration[0], default: 'absent' }],
    [{ ...declaration[0], choices: [declaration[0].choices[0], declaration[0].choices[0]] }],
    [{ ...declaration[1], default: 1 }], [{ ...declaration[2], step: 0 }], [{ ...declaration[2], default: 1.1 }]]) {
    assert.ok(appSettingDeclarationErrors(bad).length, JSON.stringify(bad));
  }
});

test('number slider metadata is optional and does not change validation or transmitted values', () => {
  const slider = { ...declaration[2], control: 'slider', unit: '%' } as const;
  assert.deepEqual(appSettingDeclarationErrors([slider]), []);
  assert.deepEqual(appSettingDeclarationErrors([{ ...slider, unit: ' dB' }]), []);
  assert.deepEqual(appSettingDeclarationErrors([{ ...slider, unit: undefined }]), []);
  for (const [extra, field] of [[{ control: 'range' }, 'control'], [{ unit: 5 }, 'unit'], [{ unit: ' ' }, 'unit'],
    [{ unit: '\n%' }, 'unit'], [{ unit: 'x'.repeat(17) }, 'unit'], [{ unit: 'x\u2028y' }, 'unit']] as const)
    assert.equal(appSettingDeclarationErrors([{ ...slider, ...extra }])[0]?.field, `appSettings.0.${field}`);
  assert.ok(appSettingDeclarationErrors([{ ...slider, min: undefined }]).length);
  assert.ok(appSettingDeclarationErrors([{ ...declaration[1], control: 'slider' }]).length);
  assert.deepEqual(appSettingValueErrors([slider], { volume: 0.7 }), []);
  for (const volume of [0.71, 1.1, '70%']) assert.equal(appSettingValueErrors([slider], { volume }).length, 1);
  assert.equal(connectAppSettings([slider], { href: 'https://example.test/' }).get('volume'), 0.5);
  assert.deepEqual(appSettingsLaunchParameters({ volume: 0.7 }), [['app-settings', '{"volume":0.7}']]);
});

test('text declarations validate exact single-line strings, positive bounds and absolute web URLs', () => {
  const plain = { id: 'plain', label: 'Text', type: 'text', default: '', maxLength: 8 } as const;
  const url = { id: 'learnMore', label: 'Learn more URL', type: 'text', format: 'url', default: 'https://example.test/' } as const;
  assert.deepEqual(appSettingDeclarationErrors([plain, url]), []);
  for (const [extra, field] of [[{ maxLength: 0 }, 'maxLength'], [{ maxLength: 513 }, 'maxLength'],
    [{ maxLength: 1.1 }, 'maxLength'], [{ format: 'email' }, 'format'], [{ default: false }, 'default'], [{ default: 'a\nb' }, 'default']] as const)
    assert.equal(appSettingDeclarationErrors([{ ...plain, ...extra }])[0]?.field, `appSettings.0.${field}`);
  assert.deepEqual(appSettingValueErrors([plain, url], { plain: ' hé & " ', learnMore: 'HTTP://example.test/path?x=1#more' }), []);
  assert.deepEqual(appSettingValueErrors([plain], { plain: '' }), []);
  assert.match(appSettingValueErrors([plain], { plain: 'x'.repeat(9) })[0].message, /at most 8/);
  for (const bad of ['', '/learn', '//example.test', 'https:example.test/', 'https:///example.test', 'https://', 'ftp://example.test/',
    'javascript:void 0', 'https://example.test/ path', 'https://example.test\\path'])
    assert.match(appSettingValueErrors([url], { learnMore: bad })[0].message, /absolute HTTP or HTTPS/, bad);
});

test('validate the effective snapshot budget, including defaults and previously approved patches', () => {
  const declarations = ['one', 'two', 'three'].map(id => ({ id, label: id, type: 'text', default: '' } as const));
  const long = 'a'.repeat(500);
  assert.deepEqual(appSettingValueErrors(declarations, { one: long, two: long }), []);
  assert.match(appSettingValueErrors(declarations, { three: long }, 'appSettings', { one: long }, { two: long })[0].message, /too long to send together/);
  assert.match(appSettingDeclarationErrors(declarations.map(d => ({ ...d, default: long })))[0].message, /too long to send together/);
  assert.deepEqual(appSettingsLaunchParameters({ one: long, two: long, three: long }), []);
});

test('arbitrary text round trips in launch URLs and inert document stamps', () => {
  const declarations = [{ id: 'caption', label: 'Caption', type: 'text', default: '' }] as const;
  const caption = ` hé🙂 & # \" </script><img> `;
  const html = '<head><title>Fixture</title></head>';
  const stamp = appSettingsDocument(html, { caption });
  assert.doesNotMatch(stamp, /<img>/);
  const stamped = runInNewContext(`${stamp.match(/<script>(.*?)<\/script>/)![1]}\nJSON.stringify(__APP_SETTINGS__)`);
  assert.equal(connectAppSettings(declarations, { href: 'https://example.test/', stamped: JSON.parse(stamped) }).get('caption'), caption);
  const href = new URL(nativeUrl);
  for (const [k, v] of appSettingsLaunchParameters({ caption })) href.searchParams.set(k, v);
  assert.equal(connectAppSettings(declarations, { href: href.href, live: false }).get('caption'), caption);
});

test('step alignment is exact across the supported decimal ranges', () => {
  const tiny = { ...declaration[2], step: 1e-9, default: 0.95 };
  assert.deepEqual(appSettingDeclarationErrors([tiny]), []);
  assert.deepEqual(appSettingValueErrors([tiny], { volume: 0.95 }), []);
  const wide = { ...declaration[2], min: -1e16, step: 1, default: 0 };
  assert.equal(appSettingDeclarationErrors([{ ...wide, default: 0.5 }])[0].field, 'appSettings.0.default');
  assert.equal(appSettingValueErrors([wide], { volume: 0.5 })[0].field, 'appSettingValues.volume');
});

test('stamp round trip is neutral and idempotent; managed launch wins per setting', () => {
  const html = '<head><script type="module" src="app.js"></script></head>';
  const snapshot = { palette: 'cool', music: false, volume: 0.7 };
  const stampedDocument = appSettingsDocument(html, snapshot);
  assert.equal(appSettingsDocument(stampedDocument, snapshot), stampedDocument);
  assert.equal(appSettingsDocument(stampedDocument, undefined), html);
  assert.equal(appSettingsDocument(html, JSON.parse('{"__proto__":"unsafe key"}')), html);
  const stamped = runInNewContext(`${stampedDocument.match(/<script>(.*?)<\/script>/)![1]}\nJSON.stringify(__APP_SETTINGS__)`);
  const url = new URL(nativeUrl);
  for (const [k, v] of appSettingsLaunchParameters({ music: true, volume: 0.1 })) url.searchParams.set(k, v);
  const settings = connectAppSettings(declaration, { href: url.href, live: false, stamped: JSON.parse(stamped) });
  assert.equal(settings.get('palette'), 'cool');
  assert.equal(settings.get('music'), true);
  assert.equal(settings.get('volume'), 0.1);
  assert.equal(settings.get('constructor'), undefined);
  assert.equal(connectAppSettings(declaration, { href: 'https://example.test/' }).get('volume'), 0.5);
  assert.deepEqual(appSettingsLaunchParameters({}), []);
});

test('polling delivers only valid changes and stops at retirement or disposal', async t => {
  let requests = 0;
  const responses = [{ music: false }, { music: 'false' }, { music: false }, { palette: 'cool', music: true }];
  const seen: unknown[] = [];
  const settings = connectAppSettings(declaration, { href: nativeUrl, intervalMs: 5, fetch: async (target) => {
    assert.equal(new URL(String(target)).pathname, '/api/app-settings');
    const snapshot = responses[requests++];
    return snapshot ? Response.json(snapshot) : new Response(null, { status: 404 });
  } });
  t.after(() => settings.dispose());
  const unsubscribe = settings.onChange('music', value => { seen.push(value); unsubscribe(); });
  settings.onChange('palette', value => seen.push(value));
  assert.equal(settings.get('music'), true);
  for (let i = 0; requests < 5 && i < 100; i++) await sleep(5);
  await sleep(25);
  assert.equal(requests, 5);
  assert.deepEqual(seen, [false, 'cool']);
  assert.equal(settings.get('music'), true);
  let signal: AbortSignal | undefined, complete!: (response: Response) => void;
  const pending = connectAppSettings(declaration, { href: nativeUrl, fetch: async (_, init) => {
    signal = init?.signal ?? undefined;
    return new Promise(resolve => { complete = resolve; });
  } });
  pending.onChange('music', () => assert.fail('disposed listener notified'));
  pending.dispose();
  assert.equal(signal?.aborted, true);
  complete(Response.json({ music: false }));
  await sleep(5);
  assert.equal(pending.get('music'), true);
  connectAppSettings([], { href: nativeUrl, fetch: async () => { assert.fail('undeclared settings polled'); } }).dispose();
});
