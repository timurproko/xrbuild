// PlatformWrite's declared shape matches what platformSaveReducer stores: a write is either not rebasing (no carried
// receipts) or a 409 rebase that carries the receipts queued before it (review FINAL-F1). The strict compile of the
// type fixture pins the declaration; the runtime case pins the reducer to it. Kept outside the timed test:run-model set.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript-5';
import { createPlatformSaves, platformSaveReducer } from '../ui/shared/models/platform-state.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

test('the PlatformWrite type fixture compiles strictly, with every expected error still an error', () => {
  const file = path.join(here, 'fixtures/platform-write-types.ts');
  const program = ts.createProgram([file], {
    strict: true, noEmit: true, target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, skipLibCheck: true, types: [],
  });
  const problems = ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  assert.deepEqual(problems, []);
});

/** Every stored write has exactly the declared discriminated shape. */
function assertDeclaredShape(write: any) {
  assert.deepEqual(Object.keys(write).filter(key => !['surface', 'choice', 'requests', 'queued', 'rebasing', 'carried'].includes(key)), []);
  if (write.rebasing === null) assert.equal(Object.hasOwn(write, 'carried'), false);
  else { assert.equal(typeof write.rebasing, 'string'); assert.ok(Array.isArray(write.carried)); }
}

test('platformSaveReducer stores normal writes without receipts and rebases with their carried receipts', () => {
  let state = createPlatformSaves();
  const send = (event: any) => { state = platformSaveReducer(state, event).state as any; const write = (state.writes as any).a; if (write) assertDeclaredShape(write); return write; };
  assert.deepEqual(send({ type: 'save-request', projectId: 'a', surface: 'display', choice: 'host:', request: 'p1' }), { surface: 'display', choice: 'host:', requests: ['p1'], queued: null, rebasing: null });
  send({ type: 'save-request', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p2' });
  assert.deepEqual(send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') }),
    { surface: 'display', choice: 'host:', requests: ['p1'], queued: null, rebasing: 'webxr:', carried: ['p2'] });
  assert.deepEqual(send({ type: 'save-request', projectId: 'a', surface: 'display', choice: 'webxr:headset', request: 'p3' }),
    { surface: 'display', choice: 'host:', requests: ['p1'], queued: { surface: 'display', choice: 'webxr:headset', requests: ['p3'] }, rebasing: 'webxr:', carried: ['p2'] });
  // The newer choice pressed during the rebase starts a fresh, unrebased write.
  assert.deepEqual(send({ type: 'rebase-settled', projectId: 'a' }), { surface: 'display', choice: 'webxr:headset', requests: ['p3'], queued: null, rebasing: null });
});
