// Effect adapters of the platform reducers, traced through a fake page IO. Every write and order request is a deferred
// the test answers explicitly (in order, refused, stale or thrown); state is asserted after those answers, never after a
// timer. Expected traces are literals.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlatformAdapters } from '../ui/platform-adapters.js';
import { PLATFORM_SLOT_MAPPING } from '../ui/platform-declarations.js';

const SLOT = (id: string) => `panel.platformSlot.${id}`;
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
const httpError = (status: number, fields?: unknown) => Object.assign(new Error(`HTTP ${status}`), { status, fields });

function world(storage: Record<string, string> = {}, ids = ['a']) {
  const store = new Map(Object.entries(storage));
  const projects = new Map(ids.map(id => [id, { id, manifest: {}, current: 'host:', saved: 'host:' }]));
  const trace: unknown[] = [], requests: any[] = [];
  let run: any = null, layout: any = { revision: 1, sections: [] };
  const answer = (kind: string, args: any) => new Promise((resolve, reject) => { requests.push({ kind, ...args, resolve, reject }); trace.push([kind, ...Object.values(args)]); });
  const io: any = {
    storage: { get: (k: string) => store.get(k) ?? null, set: (k: string, v: string) => store.set(k, v), remove: (k: string) => store.delete(k) },
    mapping: () => PLATFORM_SLOT_MAPPING,
    project: (id: string) => projects.get(id) ?? null,
    preferenceId: (p: any) => p.id,
    facts: (p: any) => ({ id: p.id, kind: 'app', current: p.current, publishShown: true, headsetChoices: ['webxr:headset'],
      options: { display: ['host:', 'webxr:'], build: ['host:', 'host:station', 'webxr:headset'] } }),
    run: () => run, jobs: () => [],
    render: (id: string) => trace.push(['render', id]),
    preview: (p: any, choice: string) => { p.current = choice; trace.push(['preview', p.id, choice]); },
    snapshot: (p: any) => ({ project: p, current: p.current }),
    restore: (base: any) => { base.project.current = base.current; trace.push(['restore', base.project.id, base.current]); },
    // The page's writes reload the projects before they settle: the fake applies the saved choice on success.
    writeChoice: (id: string, choice: string) => answer('write', { id, choice }),
    rebaseChoice: (id: string, choice: string) => answer('rebase', { id, choice }),
    failure: (e: any) => e.status ? { status: e.status, needsConfirm: false, ...(e.fields ? { fields: e.fields } : {}) } : {},
    reloadProjects: async () => { trace.push(['reload']); for (const p of projects.values()) p.current = p.saved; },
    fieldErrors: (fields: unknown) => trace.push(['field-errors', fields]),
    refreshPackageSetup: (id: string) => trace.push(['setup', id]),
    layout: () => layout, setLayout: (next: any) => { layout = next; },
    syncOrder: () => trace.push(['sync-order', [...(layout.platformSlots ?? [])]]),
    organizationRevision: (revision: unknown) => trace.push(['revision', revision]),
    toast: (t: any) => trace.push(['toast', t.title]),
    writeOrder: (w: any) => answer('write-order', { slots: [...w.slots], revision: w.revision }),
    readOrder: () => answer('read-order', {}),
  };
  const platform = createPlatformAdapters(io);
  /** Answers the oldest open request: resolve (applying a saved choice like the reload would) or reject. */
  const settle = async (outcome: 'ok' | Error, value?: unknown) => {
    const request = requests.shift();
    assert.ok(request, 'a request is open');
    if (outcome === 'ok') {
      if (request.kind === 'write' || request.kind === 'rebase') { const p = projects.get(request.id)!; p.saved = request.choice; p.current = request.choice; }
      request.resolve(value);
    } else request.reject(outcome);
    await flush();
    return request;
  };
  return { platform, store, projects, trace, requests, settle, project: (id = 'a') => projects.get(id)!,
    setRun: (r: any) => { run = r; }, layout: () => layout };
}

test('rapid presses: one write at a time, the newest queued choice is written next and settles every queued press', async () => {
  const w = world({ [SLOT('a')]: 'desktop', 'panel.surface': 'display' });
  const settled: unknown[] = [];
  const press = (surface: string, choice: string) => w.platform.press(w.project(), surface, choice).then(() => settled.push(choice));
  void press('display', 'webxr:'); void press('build', 'host:station'); void press('build', 'webxr:headset');
  await flush();
  assert.deepEqual(w.trace.filter(t => (t as any)[0] !== 'render'), [['preview', 'a', 'webxr:'], ['preview', 'a', 'host:station'], ['preview', 'a', 'webxr:headset'], ['write', 'a', 'webxr:']],
    'every press previews at once; only the first starts a write');
  assert.equal(w.store.get(SLOT('a')), 'headset', 'the slot follows the newest press at once');
  assert.equal(w.platform.saving('a'), true); assert.equal(w.platform.pendingChoice('a'), 'webxr:headset');
  let idle = false; void w.platform.settled('a').then(() => { idle = true; });
  await w.settle('ok');
  assert.deepEqual(w.requests.map(r => [r.kind, r.choice]), [['write', 'webxr:headset']], 'the queued newest choice is written next');
  assert.equal(idle, false, 'busy until the queued write lands');
  await w.settle('ok');
  assert.equal(idle, true); assert.equal(w.platform.saving('a'), false); assert.equal(w.platform.pendingChoice('a'), null);
  assert.deepEqual(settled, ['webxr:', 'host:station', 'webxr:headset']);
  assert.equal(w.store.get(SLOT('a')), 'headset', 'the saved newest press keeps its slot');
  assert.deepEqual(w.platform.states().saves, { writes: {} });
});

test('a refused (400) write restores the project, shows the field errors and puts the slot back without throwing', async () => {
  const w = world({ [SLOT('a')]: 'desktop', 'panel.surface': 'display' });
  let result: unknown = 'pending';
  void w.platform.press(w.project(), 'display', 'webxr:').then(() => { result = 'resolved'; }, e => { result = e; });
  await flush();
  assert.equal(w.store.get(SLOT('a')), 'alt'); assert.equal(w.project().current, 'webxr:');
  await w.settle(httpError(400, [{ field: 'platform', message: 'Not here' }]));
  assert.equal(result, 'resolved');
  assert.equal(w.project().current, 'host:'); assert.equal(w.store.get(SLOT('a')), 'desktop');
  assert.deepEqual(w.trace.filter(t => ['restore', 'field-errors'].includes((t as any)[0])), [['restore', 'a', 'host:'], ['field-errors', [{ field: 'platform', message: 'Not here' }]]]);
});

test('a thrown write rejects its press after the rollback ran; a stale (409) write rebases, and a press during the rebase is written after it', async () => {
  const thrown = world({ [SLOT('a')]: 'desktop' });
  const failure = new Error('offline');
  let caught: unknown = null;
  void thrown.platform.press(thrown.project(), 'display', 'webxr:').catch(e => { caught = e; });
  await flush(); await thrown.settle(failure);
  assert.equal(caught, failure); assert.equal(thrown.project().current, 'host:'); assert.equal(thrown.store.get(SLOT('a')), 'desktop');

  const w = world({ [SLOT('a')]: 'desktop' });
  const settled: unknown[] = [];
  void w.platform.press(w.project(), 'display', 'webxr:').then(() => settled.push('first'));
  await flush(); await w.settle(httpError(409));
  assert.deepEqual(w.requests.map(r => [r.kind, r.choice]), [['rebase', 'webxr:']]);
  void w.platform.press(w.project(), 'build', 'host:station').then(() => settled.push('during'));
  await flush();
  await w.settle('ok');
  assert.deepEqual(settled, ['first'], 'the rebase settles only the presses it carried');
  assert.deepEqual(w.requests.map(r => [r.kind, r.choice]), [['write', 'host:station']], 'the newer press is written after the rebase');
  await w.settle('ok');
  assert.deepEqual(settled, ['first', 'during']); assert.equal(w.project().saved, 'host:station'); assert.equal(w.store.get(SLOT('a')), 'alt');
  assert.deepEqual(w.trace.filter(t => ['write', 'rebase'].includes((t as any)[0])), [['write', 'a', 'webxr:'], ['rebase', 'a', 'webxr:'], ['write', 'a', 'host:station']]);
});

test('independent projects write in parallel and each completion settles only its own project', async () => {
  const w = world({ [SLOT('a')]: 'desktop', [SLOT('b')]: 'desktop' }, ['a', 'b']);
  void w.platform.press(w.project('a'), 'display', 'webxr:'); void w.platform.press(w.project('b'), 'build', 'host:station');
  await flush();
  assert.deepEqual(w.requests.map(r => [r.id, r.choice]), [['a', 'webxr:'], ['b', 'host:station']]);
  // b answers first: a stays saving.
  const [a, b] = w.requests.splice(0, 2);
  w.requests.push(b, a);
  await w.settle(httpError(400, [{ field: 'platform', message: 'no' }]));
  assert.equal(w.platform.saving('a'), true); assert.equal(w.platform.saving('b'), false);
  assert.equal(w.store.get(SLOT('b')), 'desktop'); assert.equal(w.store.get(SLOT('a')), 'alt');
  await w.settle('ok');
  assert.equal(w.platform.saving('a'), false); assert.equal(w.project('a').saved, 'webxr:'); assert.equal(w.project('b').current, 'host:');
});

test('a surface switch saves that surface\'s platform and puts the tab back when the save fails', async () => {
  const w = world({ [SLOT('a')]: 'alt', 'panel.surface': 'display' });
  let caught: unknown = null;
  void w.platform.switchSurface(w.project(), 'build').catch(e => { caught = e; });
  await flush();
  assert.equal(w.store.get('panel.surface'), 'build'); assert.deepEqual(w.requests.map(r => r.choice), ['host:station']);
  const failure = new Error('down');
  await w.settle(failure);
  assert.equal(caught, failure); assert.equal(w.store.get('panel.surface'), 'display'); assert.equal(w.store.get(SLOT('a')), 'alt', 'a switch never moves the slot');
});

test('a Run press from Build pins the tab, starts after the Run platform saves, and gives Build its platform back when the run ends', async () => {
  const w = world({ [SLOT('a')]: 'alt', 'panel.surface': 'build' });
  Object.assign(w.project(), { current: 'host:station', saved: 'host:station' });
  const started: string[] = [];
  const press = w.platform.runPress(w.project(), () => { started.push(w.project().saved); w.setRun({ phase: 'running', projectId: 'a' }); return 'run'; });
  await flush();
  assert.equal(w.platform.surface(w.project()), 'build', 'the pin keeps Build shown');
  assert.deepEqual(w.requests.map(r => r.choice), ['webxr:']); assert.deepEqual(started, []);
  await w.settle('ok');
  assert.equal(await press, 'run'); assert.deepEqual(started, ['webxr:'], 'the run reads the saved Run platform');
  assert.equal(w.platform.pinned(), true, 'the running app holds the pin');
  w.setRun({ phase: 'idle', projectId: 'a' });
  void w.platform.releasePins(); await flush();
  assert.deepEqual(w.requests.map(r => r.choice), ['host:station'], 'Build gets its platform back while still pinned');
  assert.equal(w.platform.pinned(), true);
  await w.settle('ok');
  assert.equal(w.platform.pinned(), false); assert.equal(w.project().saved, 'host:station');

  // A failed Run platform save still ends the pin, and the run does not start.
  const f = world({ [SLOT('a')]: 'alt', 'panel.surface': 'build' });
  Object.assign(f.project(), { current: 'host:station', saved: 'host:station' });
  let ran = false, caught: unknown = null;
  const failing = f.platform.runPress(f.project(), () => { ran = true; }).catch(e => { caught = e; });
  await flush(); await f.settle(new Error('no'));
  await failing;
  assert.equal(ran, false); assert.equal((caught as Error).message, 'no'); assert.equal(f.platform.pinned(), false);
});

test('slot order: a drop shows at once, a load begun before it keeps the dropped order, and a failed write recovers the saved order', async () => {
  const w = world();
  const epoch = w.platform.orderEpoch();
  w.platform.reorder({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  assert.deepEqual(w.layout().platformSlots, ['alt', 'desktop', 'headset']);
  assert.deepEqual(w.requests.map(r => [r.kind, r.slots, r.revision]), [['write-order', ['alt', 'desktop', 'headset'], 1]]);
  w.platform.reorder({ type: 'projects-loaded', layout: { revision: 1, sections: [{ name: 'x', items: [] }] }, epoch });
  assert.deepEqual(w.layout().platformSlots, ['alt', 'desktop', 'headset'], 'a reload read before the drop keeps it');
  await w.settle('ok', { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] });
  assert.equal(w.layout().revision, 2);
  w.platform.reorder({ type: 'order-incoming', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } });
  assert.deepEqual(w.trace.filter(t => (t as any)[0] === 'toast'), [], 'its own echo is a receipt, not a change');

  w.platform.reorder({ type: 'order-drop', slots: ['headset', 'alt', 'desktop'] });
  await w.settle(new Error('stale'));
  assert.deepEqual(w.requests.map(r => r.kind), ['read-order']);
  await w.settle('ok', { revision: 3, platformSlots: ['desktop', 'alt', 'headset'] });
  assert.deepEqual(w.layout().platformSlots, ['desktop', 'alt', 'headset']); assert.equal(w.layout().revision, 3);
  assert.deepEqual(w.trace.filter(t => (t as any)[0] === 'toast'), [['toast', 'Not saved']]);
});
