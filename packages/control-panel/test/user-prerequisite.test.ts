import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { prerequisiteRequest, prerequisiteTranscript, prerequisiteCancel, resolvePrerequisiteLaunch, userPrerequisite, type PrerequisiteOperationContext } from '../src/user-prerequisite.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

const declaration = () => ({ version: 2, id: 'surface', label: 'Surface', program: 'engine/tool.exe', settingsVersion: 1, capabilities: [], packagePolicy: { version: 1, prerequisite: surfacePrerequisite() } });
for (const [label, newline] of [['LF', '\n'], ['CRLF', '\r\n']]) test(`documented declaration parses as the neutral fixture (${label})`, async () => {
  const source = await fs.readFile(new URL('../../../docs/user-prerequisites.md', import.meta.url), 'utf8');
  const doc = source.replace(/\r?\n/g, newline);
  const example = /```json\r?\n([\s\S]*?)\r?\n```/.exec(doc);
  assert.ok(example, `the documented JSON example is found with ${label} line endings`);
  assert.deepEqual(userPrerequisite(JSON.parse(example[1])), surfacePrerequisite());
});
test('optional prerequisite is data-only, strict, cloned and absent for existing policies', () => {
  const value = declaration(), parsed = handMeshDeclaration(value);
  assert.deepEqual(parsed.packagePolicy?.prerequisite, surfacePrerequisite());
  value.packagePolicy.prerequisite.store.child = 'Changed';
  assert.equal(parsed.packagePolicy?.prerequisite?.store.child, 'SurfaceData');
  assert.equal(handMeshDeclaration({ ...declaration(), packagePolicy: { version: 1 } }).packagePolicy?.prerequisite, undefined);
  assert.throws(() => handMeshDeclaration({ ...declaration(), version: 1 }));
});
test('declaration rejects unknowns, executable search, shell, roots, unsafe store and excessive bounds', () => {
  const mutations: ((p: any) => void)[] = [p => p.extra = true, p => p.version = 2, p => p.store.extra = true,
    p => p.store.child = '../store', p => p.store.child = 'CON', p => p.store.child = 'C:/store', p => p.store.knownFolder = 'home',
    p => p.store.schema = '', p => p.store.version = 0, p => p.texts.title = '<b>Install</b>', p => p.texts.title = 'a'.repeat(81),
    p => p.texts.status = 'file:///home/data', p => p.accept = ['*'], p => p.accept = ['.zip', '.zip'],
    p => p.check.program = 'tool', p => p.check.program = 'C:/tool.exe', p => p.check.cwd = '../engine',
    p => p.check.args = ['cmd && tool'], p => p.check.args = [{ capability: 'input-file' }],
    p => p.install.args = [{ capability: 'user-store' }], p => p.install.args.push({ capability: 'scratch' }),
    p => p.limits.installMs = 120001, p => p.limits.archiveBytes = -1, p => p.limits.extra = 1,
    p => delete p.texts.fileLabel];
  for (const mutate of mutations) {
    const p = surfacePrerequisite(); mutate(p);
    // A relative program is admitted syntactically; inventory membership rejects discovery-like names.
    if (p.check.program === 'tool') assert.throws(() => resolvePrerequisiteLaunch(userPrerequisite(p).check, ['engine/tool.exe']));
    else assert.throws(() => userPrerequisite(p), String(mutate));
  }
});
test('package operands refer only to shipped files relative to cwd; capabilities remain typed', () => {
  const p = surfacePrerequisite();
  p.check.args.push({ file: 'config.json', flag: '--config' });
  assert.deepEqual(resolvePrerequisiteLaunch(p.check, ['engine/tool.exe', 'engine/config.json']), p.check);
  assert.throws(() => resolvePrerequisiteLaunch(p.check, ['engine/tool.exe']));
  assert.throws(() => resolvePrerequisiteLaunch(p.install, ['other.exe']));
});
function context(operation: 'check' | 'install' = 'check'): PrerequisiteOperationContext {
  return { id: 'operation-one', operation, declaration: surfacePrerequisite(), ...(operation === 'check' ? { snapshot: 'snapshot-one' } : {}), grants: [
    { kind: 'user-store', token: 'store-one', access: 'read' }, ...(operation === 'install' ? [
      { kind: 'input-file' as const, token: 'input-one', access: 'read' as const }, { kind: 'scratch' as const, token: 'scratch-one', access: 'candidate' as const }] : [])] };
}
const result = (state: string) => ({ version: 1, id: 'operation-one', type: 'result', state });
const available = () => ({ ...result('available'), snapshot: 'snapshot-one', store: { schema: 'surface-store', version: 1, compatibility: 'cpu-one' }, files: [{ file: 'data.bin', bytes: 3, sha256: 'a'.repeat(64) }] });
test('requests require the exact host-owned grant set; app paths and foreign tokens cannot grant access', () => {
  for (const operation of ['check', 'install'] as const) {
    const ctx = context(operation), request = { version: 1, id: ctx.id, operation, capabilities: ctx.grants, ...(ctx.snapshot ? { snapshot: ctx.snapshot } : {}) };
    assert.deepEqual(prerequisiteRequest(request, ctx), request);
    assert.throws(() => prerequisiteRequest({ ...request, path: 'C:/archive.zip' }, ctx));
    assert.throws(() => prerequisiteRequest({ ...request, capabilities: [{ ...ctx.grants[0], token: 'foreign' }] }, ctx));
    assert.throws(() => prerequisiteRequest({ ...request, capabilities: [] }, ctx));
    assert.throws(() => prerequisiteRequest(request, { ...ctx, id: 'other' }));
  }
});
test('bounded transcripts distinguish validation, missing, invalid, incompatible, cancelled and candidate', () => {
  for (const state of ['missing', 'invalid', 'incompatible', 'cancelled', 'failed']) assert.equal(prerequisiteTranscript(context())(result(state)).state, state);
  assert.equal(prerequisiteTranscript(context())(available()).state, 'available');
  assert.equal(prerequisiteTranscript(context('install'))(result('candidate')).state, 'candidate');
  assert.throws(() => prerequisiteTranscript(context('install'))(available()), 'converter completion is not validation');
  assert.throws(() => prerequisiteTranscript(context())(result('available')), 'success needs fresh snapshot evidence');
  const read = prerequisiteTranscript(context());
  read({ version: 1, id: 'operation-one', type: 'progress', step: 'checking', percent: 42 });
  read(available()); assert.throws(() => read(available()), 'no messages after terminal result');
  assert.deepEqual(prerequisiteCancel({ version: 1, id: 'operation-one', type: 'cancel' }, 'operation-one'), { version: 1, id: 'operation-one', type: 'cancel' });
  assert.throws(() => prerequisiteCancel({ version: 1, id: 'foreign', type: 'cancel' }, 'operation-one'));
});
test('foreign, excessive, incompatible and ambiguous evidence fails closed', () => {
  for (const mutate of [(r: any) => r.id = 'foreign', (r: any) => r.version = 2, (r: any) => r.snapshot = 'old',
    (r: any) => r.store.compatibility = 'other', (r: any) => r.extra = true, (r: any) => r.files[0].file = '../data',
    (r: any) => r.files[0].bytes = 129 * 2 ** 20, (r: any) => r.files.push({ ...r.files[0], file: 'DATA.bin' }),
    (r: any) => r.files.push({ ...r.files[0], file: 'data.bin/child' }), (r: any) => r.files = Array(4097).fill(r.files[0])]) {
    const r = available(); mutate(r); assert.throws(() => prerequisiteTranscript(context())(r));
  }
  assert.throws(() => prerequisiteTranscript(context())({ ...result('failed'), code: 'a'.repeat(8192) }));
  assert.throws(() => prerequisiteTranscript(context())({ version: 1, id: 'operation-one', type: 'progress', step: 'checking', percent: 101 }));
  const poisoned = prerequisiteTranscript(context());
  assert.throws(() => poisoned({ ...result('failed'), id: 'foreign' }));
  assert.throws(() => poisoned(available()), 'an invalid transcript cannot recover into an available result');
});
