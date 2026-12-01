import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meshDiagnostics, meshDiagnostic, tagMeshDiagnostic, meshVisualDiagnostic } from '../../runtime/src/hand-mesh-diagnostics.ts';

test('visibility trace is opt-in, bounded, ordered and owns its snapshots', () => {
  meshDiagnostics.stop();
  const row = { event: 'render' as const, client: 1, at: 1, id: 2, reason: 'no-surface' };
  meshDiagnostic(row); assert.deepEqual(meshDiagnostics.snapshot(), []);
  meshDiagnostics.start(3);
  for (let at = 0; at < 7; at++) meshDiagnostic({ ...row, at });
  assert.deepEqual(meshDiagnostics.snapshot().map(r => r.at), [4, 5, 6]);
  const copy = meshDiagnostics.snapshot(); copy[0].reason = 'changed';
  assert.equal(meshDiagnostics.snapshot()[0].reason, 'no-surface');
  const surface = { id: 2 };
  tagMeshDiagnostic(surface, 12, 45);
  meshVisualDiagnostic(surface, 'visual', 'surface-attached');
  meshVisualDiagnostic(surface, 'draw', 'on-before-render');
  assert.deepEqual(meshDiagnostics.snapshot().slice(-2).map(({ event, client, render, id }) => ({ event, client, render, id })), [
    { event: 'visual', client: 12, render: 45, id: 2 }, { event: 'draw', client: 12, render: 45, id: 2 },
  ]);
  meshDiagnostics.stop(); const before = meshDiagnostics.snapshot(); meshDiagnostic(row);
  assert.deepEqual(meshDiagnostics.snapshot(), before);
});
