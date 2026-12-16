import assert from 'node:assert/strict';
import test from 'node:test';
import { admitPortablePluginBlocks, checkPortablePluginDeclaration, parsePluginBlocks, portablePluginRegistry, PortableRunValueError, type PluginBlock } from '../src/portable-run-plugins.ts';

const OWNER = 'workspace:tracker';
const declaration = (extra = {}) => ({ version: 1, schema: 'smoothing', schemaVersion: '1.2.0', platforms: ['desktop', 'browser'],
  fields: { enabled: { type: 'boolean' }, amount: { type: 'number', min: -1, max: 1 }, steps: { type: 'number', min: 1, max: 8, integer: true }, mode: { type: 'enum', options: ['fast', 'smooth'] } }, ...extra });
const block = (values: unknown = { enabled: false }, extra = {}) => ({ owner: OWNER, schema: 'smoothing', schemaVersion: '1.2.0', values, ...extra }) as PluginBlock;
const registry = portablePluginRegistry([checkPortablePluginDeclaration(OWNER, declaration())]);
const reason = (value: PluginBlock, platform: any = 'desktop', known = registry) => admitPortablePluginBlocks(platform, [value], known).unavailable[0]?.reason ?? 'admitted';
const refusedBlock = (raw: unknown, label = JSON.stringify(raw)) => assert.throws(() => parsePluginBlocks([raw]), PortableRunValueError, `must refuse ${label}`);
const refusedDeclaration = (raw: unknown, owner = OWNER) => assert.throws(() => checkPortablePluginDeclaration(owner, raw), PortableRunValueError, `must refuse ${owner} ${JSON.stringify(raw)}`);

test('exact schemas admit booleans, tokens and numbers inside their boundaries', () => {
  for (const values of [{ enabled: true }, { enabled: false }, { amount: -1 }, { amount: 1 }, { amount: 0.25 }, { steps: 1 }, { steps: 8 }, { mode: 'fast' }, { enabled: true, amount: 0, steps: 2, mode: 'smooth' }])
    assert.equal(reason(block(values)), 'admitted', JSON.stringify(values));
  for (const values of [{ enabled: 1 }, { enabled: 'fast' }, { amount: -1.01 }, { amount: 1.01 }, { amount: true }, { steps: 0 }, { steps: 9 }, { steps: 1.5 }, { mode: 'slow' }, { mode: true }, { other: true }, { enabled: true, other: 1 }])
    assert.equal(reason(block(values)), 'invalid-values', JSON.stringify(values));
});
test('owner, exact version and platform each gate admission', () => {
  assert.equal(reason(block(undefined, { owner: 'bundled:tracker' })), 'owner-unavailable');
  assert.equal(reason(block(undefined, { owner: 'workspace:other' })), 'owner-unavailable');
  for (const schemaVersion of ['1.2.1', '1.1.0', '2.0.0']) assert.equal(reason(block(undefined, { schemaVersion })), 'schema-unavailable');
  assert.equal(reason(block(undefined, { schema: 'other' })), 'schema-unavailable');
  assert.equal(reason(block(), 'headset'), 'platform-mismatch');
  assert.throws(() => admitPortablePluginBlocks('visor' as any, [], registry), PortableRunValueError);
});
test('only trusted discovery names an owner and only checked declarations register', () => {
  refusedDeclaration(declaration({ owner: 'bundled:other' }));
  assert.equal(checkPortablePluginDeclaration('bundled:other', declaration()).owner, 'bundled:other');
  assert.throws(() => portablePluginRegistry([{ ...checkPortablePluginDeclaration(OWNER, declaration()) }]), /not checked/);
  for (const owner of ['tracker', 'remote:tracker', 'workspace:', 'workspace:Tracker', 'workspace:../x', `workspace:${'a'.repeat(65)}`, '']) refusedDeclaration(declaration(), owner);
});
test('duplicate schemas and blocks never pick a winner', () => {
  const one = checkPortablePluginDeclaration(OWNER, declaration()), two = checkPortablePluginDeclaration(OWNER, declaration({ platforms: ['headset'] }));
  for (const pair of [[one, two], [two, one], [one, one]]) assert.throws(() => portablePluginRegistry(pair), /more than once/);
  const versions = portablePluginRegistry([one, checkPortablePluginDeclaration(OWNER, declaration({ schemaVersion: '2.0.0' })), checkPortablePluginDeclaration('bundled:tracker', declaration())]);
  assert.equal(reason(block(undefined, { schemaVersion: '2.0.0' }), 'desktop', versions), 'admitted');
  assert.throws(() => parsePluginBlocks([block({ enabled: true }), block({ enabled: false })]), /distinct/);
});
test('a checked declaration is a frozen copy', () => {
  const raw = declaration(), checked = checkPortablePluginDeclaration(OWNER, raw);
  raw.fields.mode.options.push('slow'); raw.platforms.push('headset');
  assert.deepEqual(checked.platforms, ['desktop', 'browser']); assert.deepEqual((checked.fields.mode as any).options, ['fast', 'smooth']);
  assert.throws(() => { (checked.fields.mode as any).options.push('slow'); }, TypeError);
  assert.throws(() => { (checked.fields as any).extra = { type: 'boolean' }; }, TypeError);
});
test('declarations are passive, bounded and strict', () => {
  const field = (value: unknown, key = 'value') => declaration({ fields: { [key]: value } });
  for (const extra of [{ version: 2 }, { schema: 'Bad' }, { schema: 'constructor' }, { platforms: [] }, { platforms: ['visor'] }, { platforms: ['desktop', 'desktop'] }, { fields: {} }, { fields: [] }, { bindings: {} },
    ...['1.2', '1.2.0-beta', '01.2.0', '1.2.x', '^1.2.0', '10000.0.0', 1].map(schemaVersion => ({ schemaVersion }))]) refusedDeclaration(declaration(extra));
  for (const bad of [null, { type: 'text' }, { type: 'boolean', default: true }, { type: 'boolean', binding: 'x' }, { type: 'number' }, { type: 'number', min: 2, max: 1 }, { type: 'number', min: 0, max: 1_000_001 },
    { type: 'number', min: 0, max: Infinity }, { type: 'number', min: 0.2, max: 0.8, integer: true }, { type: 'number', min: 0, max: 1, integer: 1 }, { type: 'enum', options: [] }, { type: 'enum', options: ['a', 'a'] },
    { type: 'enum', options: ['Free text'] }, { type: 'enum', options: ['constructor'] }, { type: 'enum', options: Array.from({ length: 17 }, (_, i) => `o${i}`) }]) refusedDeclaration(field(bad));
  for (const key of ['Bad', 'a_b', '1a', 'constructor', 'prototype', 'a'.repeat(33), 'secret', 'api-key', 'access-token', 'device-serial', 'model-path', 'filepath', 'base-url', 'serverurl', 'output-dir', 'transport', 'key-binding', 'com-port', 'credentials', 'password'])
    refusedDeclaration(field({ type: 'boolean' }, key));
  for (const key of ['finger-curl', 'profile', 'support', 'keyboard-step', 'smooth-amount']) assert.ok(checkPortablePluginDeclaration(OWNER, field({ type: 'boolean' }, key)));
  refusedDeclaration(declaration({ fields: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`f${i}`, { type: 'boolean' }])) }));
});
test('stored blocks refuse anything that is not a bounded scalar under a safe key', () => {
  for (const values of [{}, [], null, { a: null }, { a: 'Free text' }, { a: '../x' }, { a: 'https://example.invalid' }, { a: { b: 1 } }, { a: [1] }, { a: NaN }, { a: Infinity }, { a: 1_000_001 }, { a: -1_000_001 }, { a: () => 1 }, { a: undefined },
    { constructor: true }, { Bad: true }, { secret: true }, { 'device-serial': 1 }, { 'model-path': 'x' }]) refusedBlock(block(values));
  refusedBlock(JSON.parse(`{"owner":"${OWNER}","schema":"s","schemaVersion":"1.0.0","values":{"__proto__":true}}`), '__proto__');
  for (const extra of [{ owner: 'tracker' }, { schema: '' }, { schemaVersion: 'latest' }, { admitted: true }]) refusedBlock(block(undefined, extra));
  assert.deepEqual(parsePluginBlocks([block({ a: -1_000_000, b: 1_000_000, c: -0 })])[0].values, { a: -1_000_000, b: 1_000_000, c: 0 });
});
test('count and byte caps hold', () => {
  const wide = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`f${i}`, true]));
  assert.equal(Object.keys(parsePluginBlocks([block(wide(16))])[0].values).length, 16); refusedBlock(block(wide(17)));
  const many = (count: number, values: unknown) => Array.from({ length: count }, (_, i) => block(values, { schema: `s${i}` }));
  assert.equal(parsePluginBlocks(many(16, { a: 1 })).length, 16);
  assert.throws(() => parsePluginBlocks(many(17, { a: 1 })), /more than 16/);
  const long = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`${'k'.repeat(30)}-${String.fromCharCode(97 + i)}`, 'v'.repeat(32)]));
  const widest = block(long, { owner: `workspace:${'a'.repeat(64)}`, schema: 's'.repeat(32), schemaVersion: '9999.9999.9999' });
  assert.ok(Buffer.byteLength(JSON.stringify(parsePluginBlocks([widest])[0])) <= 2048, 'the other limits already keep the widest block inside its byte cap');
  assert.ok(parsePluginBlocks(many(6, long))); assert.throws(() => parsePluginBlocks(many(7, long)), /oversized/);
});
test('an unavailable owner keeps its data readable until the exact schema returns and accepts it', () => {
  const stored = parsePluginBlocks([block({ enabled: true, steps: 3 })]), before = structuredClone(stored);
  assert.deepEqual(admitPortablePluginBlocks('desktop', stored, portablePluginRegistry([])),
    { admitted: [], unavailable: [{ owner: OWNER, schema: 'smoothing', schemaVersion: '1.2.0', reason: 'owner-unavailable' }] });
  assert.deepEqual(stored, before);
  const returned = admitPortablePluginBlocks('desktop', stored, registry);
  assert.deepEqual(returned, { admitted: before, unavailable: [] });
  returned.admitted[0].values.enabled = false;
  assert.deepEqual(stored, before, 'admitted blocks are detached');
  const narrower = portablePluginRegistry([checkPortablePluginDeclaration(OWNER, declaration({ fields: { enabled: { type: 'boolean' } } }))]);
  assert.equal(reason(stored[0], 'desktop', narrower), 'invalid-values', 'returning needs revalidation');
});
