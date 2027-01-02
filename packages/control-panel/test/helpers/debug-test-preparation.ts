// A Debug Test starts only once its Prerequisites are ready, and what it copies, builds or installs is a Prerequisites row
// with its own button. These make those rows ready before Play, as a person does, for tests of what happens after Play.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import type { PreparationPorts } from '../../src/debug-test-preparation.ts';
import type { TestPrerequisites } from '../../ui/shared/models/debug-tests.ts';

export type TestSelection = { check: string; platform: string; part: string; app: string };

/** Presses each missing preparation row's button (Prepare, Build and the like) and waits for its job, until none is left. */
export async function prepareDebugTest(url: string, selection: TestSelection): Promise<TestPrerequisites> {
  const post = (route: string, body: object) => fetch(`${url}api/debug/tests/${route}`, {
    method: 'POST', headers: { origin: new URL(url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  for (const end = Date.now() + 60000; Date.now() < end; await delay(100)) {
    const list = await (await post('prerequisites', selection)).json() as TestPrerequisites;
    if (list.installing) continue;
    const next = list.items.find(item => item.verb && item.state === 'missing');
    if (!next) return list;
    assert.equal(next.failed, undefined, `${next.label} failed`);
    const started = await post('install', { ...selection, step: next.id, acceptTerms: false });
    assert.equal(started.status, 202, `${next.label}: ${await started.text()}`);
  }
  assert.fail(`${selection.check} was not prepared within a minute`);
}

/** Preparation whose Build makes the test app package and installs it on a Quest at once, with no Gradle or headset. */
export function instantTestPackage(): Partial<PreparationPorts> {
  const built = { apk: 'test-app.apk', sha256: 'fixture', version: 'fixture' };
  let installed: string | null = null;
  return {
    packageInputs: async () => 'fixture', build: async () => built, sha256: async () => built.sha256,
    quest: async () => ({ serial: 'fixture' }), installed: async () => installed, install: async (_serial, pkg) => { installed = pkg.version; },
  };
}
