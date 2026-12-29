// Effect adapters of the platform reducers, traced through a fake page IO. Every write and order request is a deferred
// the test answers explicitly (in order, refused, stale or thrown); state is asserted after those answers, never after a
// timer. Expected traces are literals.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlatformAdapters } from '../ui/shared/models/platform-adapters.ts';
import { PLATFORM_SLOT_MAPPING } from '../ui/shared/models/platform-declarations.ts';
import { platformSlotFor } from '../ui/shared/models/platform-order.ts';

/** Where this fake page keeps what the panel has saved as an app's slot. */
const SLOT = (id: string) => `slot.${id}`;
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
const httpError = (status: number, fields?: unknown) => Object.assign(new Error(`HTTP ${status}`), { status, fields });

function world(storage: Record<string, string> = {}, ids = ['a']) {
  const store = new Map(Object.entries(storage));
  const projects = new Map(ids.map(id => [id, { id, manifest: {}, current: 'host:', saved: 'host:' }]));
  const trace: unknown[] = [], requests: any[] = [];
  let run: any = null, layout: any = { revision: 1, sections: [] };
  const answer = (kind: string, args: any) => new Promise((resolve, reject) => { requests.push({ kind, ...args, resolve, reject }); trace.push([kind, ...Object.values(args)]); });
  const io: any = {
    storage: { get: (k: string) => store.get(k) ?? null, set: (k: string, v: string) => store.set(k, v) },
    slot: (id: string) => store.get(SLOT(id)) ?? null,
    mapping: () => PLATFORM_SLOT_MAPPING,
    project: (id: string) => projects.get(id) ?? null,
    facts: (p: any) => ({ id: p.id, kind: 'app', current: p.current, saved: p.built ?? 'host:', publishShown: true, headsetChoices: ['webxr:headset'],
      options: { display: ['host:', 'webxr:'], build: ['host:', 'host:station', 'webxr:headset'] } }),
    run: () => run, jobs: () => [],
    render: (id: string) => trace.push(['render', id]),
    preview: (p: any, choice: string) => { p.current = choice; trace.push(['preview', p.id, choice]); },
    present: (p: any, choice: string) => { p.current = choice; trace.push(['present', p.id, choice]); },
    snapshot: (p: any) => ({ project: p, current: p.current }),
    restore: (base: any) => { base.project.current = base.current; trace.push(['restore', base.project.id, base.current]); },
    // The page's writes reload the projects before they settle: the fake applies the saved choice on success.
    writeChoice: (id: string, surface: string, choice: string) => answer('write', { id, choice, surface }),
    rebaseChoice: (id: string, surface: string, choice: string) => answer('rebase', { id, choice, surface }),
    failure: (e: any) => e.status ? { status: e.status, needsConfirm: false, ...(e.fields ? { fields: e.fields } : {}) } : {},
    reloadProjects: async () => { trace.push(['reload']); for (const p of projects.values()) p.current = p.saved; },
    fieldErrors: (fields: unknown) => trace.push(['field-errors', fields]),
    refreshPackageSetup: (id: string) => trace.push(['setup', id]),
    layout: () => layout, setLayout: (next: any) => { layout = next; },
    syncOrder: () => trace.push(['sync-order', layout.platformTabOrders]),
    organizationRevision: (revision: unknown) => trace.push(['revision', revision]),
    toast: (t: any) => trace.push(['toast', t.title]),
    writeOrder: ({ surface, order, revision }: Parameters<Parameters<typeof createPlatformAdapters>[0]['writeOrder']>[0]) =>
      answer('write-order', { surface, order, revision }),
    readOrder: () => answer('read-order', {}),
  };
  const platform = createPlatformAdapters(io);
  /** Answers the oldest open request: resolve (applying a saved choice like the reload would) or reject. */
  const settle = async (outcome: 'ok' | Error, value?: unknown) => {
    const request = requests.shift();
    assert.ok(request, 'a request is open');
    if (outcome === 'ok') {
      if (request.kind === 'write' || request.kind === 'rebase') { const p = projects.get(request.id)!; p.saved = request.choice; p.current = request.choice; if (request.surface === 'build') p.built = request.choice; else store.set(SLOT(request.id), platformSlotFor(request.choice, request.surface, PLATFORM_SLOT_MAPPING)!); }
      request.resolve(value);
    } else request.reject(outcome);
    await flush();
    return request;
  };
  /** The slot the page shows: the pressed one while it saves, else the saved one. */
  const slot = (id = 'a') => Object.keys(PLATFORM_SLOT_MAPPING).find(key => (PLATFORM_SLOT_MAPPING as any)[key].build === platform.slotChoice(projects.get(id) as any, 'build')) ?? null;
  return { slot, platform, store, projects, trace, requests, settle, project: (id = 'a') => projects.get(id)!,
    setRun: (r: any) => { run = r; }, layout: () => layout };
}

test('rapid presses: one write at a time per surface, the newest queued choice is written next and settles every queued press', async () => {
  const w = world({ [SLOT('a')]: 'desktop', 'panel.surface': 'build' });
  const settled: unknown[] = [];
  const press = (surface: string, choice: string) => w.platform.press(w.project(), surface, choice).then(() => settled.push(choice));
  void press('build', 'host:station'); void press('build', 'webxr:headset'); void press('display', 'webxr:');
  await flush();
  assert.deepEqual(w.trace.filter(t => (t as any)[0] !== 'render'), [['preview', 'a', 'host:station'], ['preview', 'a', 'webxr:headset'], ['write', 'a', 'host:station', 'build']],
    'both Build presses preview at once; only the first starts a write; the Run press waits, as the queue holds one surface');
  assert.equal(w.slot('a'), 'desktop', 'a Build press leaves Run\'s slot');
  assert.equal(w.platform.saving('a'), true); assert.equal(w.platform.pendingChoice('a'), 'webxr:headset');
  let idle = false; void w.platform.settled('a').then(() => { idle = true; });
  await w.settle('ok');
  assert.deepEqual(w.requests.map(r => [r.kind, r.choice, r.surface]), [['write', 'webxr:headset', 'build']], 'the queued newest choice is written next');
  assert.equal(idle, false, 'busy until the queued write lands');
  await w.settle('ok');
  assert.deepEqual(w.requests.map(r => [r.kind, r.choice, r.surface]), [['write', 'webxr:', 'display']], 'the Run press writes once the Build writes landed');
  assert.equal(w.slot('a'), 'alt', 'the Run press is the slot');
  await w.settle('ok');
  assert.equal(w.platform.saving('a'), false); assert.equal(w.platform.pendingChoice('a'), null);
  assert.deepEqual(settled, ['host:station', 'webxr:headset', 'webxr:']);
  assert.deepEqual(w.platform.states().saves, { writes: {} });
});

test('a refused (400) write restores the project, shows the field errors and puts the slot back without throwing', async () => {
  const w = world({ [SLOT('a')]: 'desktop', 'panel.surface': 'display' });
  let result: unknown = 'pending';
  void w.platform.press(w.project(), 'display', 'webxr:').then(() => { result = 'resolved'; }, e => { result = e; });
  await flush();
  assert.equal(w.slot('a'), 'alt'); assert.equal(w.project().current, 'webxr:');
  await w.settle(httpError(400, [{ field: 'platform', message: 'Not here' }]));
  assert.equal(result, 'resolved');
  assert.equal(w.project().current, 'host:'); assert.equal(w.slot('a'), 'desktop');
  assert.deepEqual(w.trace.filter(t => ['restore', 'field-errors'].includes((t as any)[0])), [['restore', 'a', 'host:'], ['field-errors', [{ field: 'platform', message: 'Not here' }]]]);
});

test('a thrown write rejects its press after the rollback ran; a stale (409) write rebases, and a press during the rebase is written after it', async () => {
  const thrown = world({ [SLOT('a')]: 'desktop' });
  const failure = new Error('offline');
  let caught: unknown = null;
  void thrown.platform.press(thrown.project(), 'display', 'webxr:').catch(e => { caught = e; });
  await flush(); await thrown.settle(failure);
  assert.equal(caught, failure); assert.equal(thrown.project().current, 'host:'); assert.equal(thrown.slot('a'), 'desktop');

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
  assert.deepEqual(settled, ['first', 'during']); assert.equal(w.project().saved, 'host:station'); assert.equal(w.slot('a'), 'alt');
  assert.deepEqual(w.trace.filter(t => ['write', 'rebase'].includes((t as any)[0])), [['write', 'a', 'webxr:', 'display'], ['rebase', 'a', 'webxr:', 'display'], ['write', 'a', 'host:station', 'build']]);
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
  assert.equal(w.slot('b'), 'desktop'); assert.equal(w.slot('a'), 'alt');
  await w.settle('ok');
  assert.equal(w.platform.saving('a'), false); assert.equal(w.project('a').saved, 'webxr:'); assert.equal(w.project('b').current, 'host:');
});

test('a surface switch shows that surface\'s platform and saves nothing', async () => {
  const w = world({ [SLOT('a')]: 'alt', 'panel.surface': 'display' });
  await w.platform.switchSurface(w.project(), 'build');
  assert.equal(w.store.get('panel.surface'), 'build'); assert.equal(w.project().current, 'host:', 'Build shows its own platform, not the Station Run\'s Browser pairs with'); assert.equal(w.project().saved, 'host:');
  assert.deepEqual(w.requests, []); assert.equal(w.slot(), 'alt');
});

test('a slot another page saved shows once nothing of this page is being saved', async () => {
  const w = world({ [SLOT('a')]: 'desktop' });
  void w.platform.press(w.project(), 'display', 'webxr:'); await flush();
  assert.equal(w.slot(), 'alt'); await w.settle('ok'); assert.equal(w.slot(), 'alt');
  w.store.set(SLOT('a'), 'headset'); assert.equal(w.slot(), 'headset');
});

test('a Run press from Build keeps the tab, waits for a platform save, saves none itself and ends the pin with the run', async () => {
  const w = world({ [SLOT('a')]: 'desktop', 'panel.surface': 'build' });
  void w.platform.press(w.project(), 'build', 'host:station'); await flush();
  let started = 0;
  const press = w.platform.runPress(w.project(), () => { started++; w.setRun({ phase: 'running', projectId: 'a' }); return 'run'; });
  await flush();
  assert.equal(w.platform.surface(w.project()), 'build'); assert.equal(started, 0, 'the platform is still being saved');
  await w.settle('ok');
  assert.equal(await press, 'run'); assert.deepEqual(w.requests, []); assert.equal(w.platform.pinned(), true, 'the running app holds the pin');
  w.setRun({ phase: 'idle', projectId: 'a' }); await w.platform.releasePins();
  assert.equal(w.platform.pinned(), false); assert.equal(w.project().current, 'host:station'); assert.deepEqual(w.requests, []);

  const f = world({ [SLOT('a')]: 'alt', 'panel.surface': 'build' });
  Object.assign(f.project(), { current: 'host:station', saved: 'host:station' });
  await assert.rejects(f.platform.runPress(f.project(), () => { throw new Error('refused'); }), /refused/);
  assert.equal(f.platform.pinned(), false, 'a refused start ends the pin');
});

// Platform targets spec: the page adapter sends the edit to its own surface and applies the saved snapshot.
test('platform adapter sends the dropped surface and uses the recovery read after a refusal', async () => {
  const w = world();
  const run = ['webxr:', 'host:', 'webxr:headset'];
  const build = ['host:station', 'host:', 'webxr:headset'];
  const platformSlots = ['desktop', 'alt', 'headset'];
  const epoch = w.platform.orderEpoch();
  w.platform.reorder({ type: 'order-drop', surface: 'run', order: run });
  assert.deepEqual(w.layout().platformTabOrders, { run });
  assert.deepEqual(w.requests.map(r => [r.kind, r.surface, r.order, r.revision]), [['write-order', 'run', run, 1]]);
  w.platform.reorder({ type: 'projects-loaded', layout: { revision: 1, sections: [{ name: 'demos', items: ['launcher'] }] }, epoch });
  assert.deepEqual(w.layout().platformTabOrders, { run });
  const accepted = { revision: 2, platformSlots, platformTabOrders: { run } };
  await w.settle('ok', accepted);
  w.platform.reorder({ type: 'order-incoming', saved: accepted });
  assert.deepEqual(w.trace.filter(t => (t as any)[0] === 'sync-order'), [['sync-order', { run }]]);

  w.platform.reorder({ type: 'order-drop', surface: 'build', order: build });
  assert.deepEqual(w.requests.map(r => [r.kind, r.surface, r.order, r.revision]), [['write-order', 'build', build, 2]]);
  await w.settle(new Error('stale'));
  assert.deepEqual(w.requests.map(r => r.kind), ['read-order']);
  await w.settle('ok', { ...accepted, revision: 3 });
  assert.deepEqual(w.layout().platformTabOrders, { run });
  assert.equal(w.layout().revision, 3);
  assert.deepEqual(w.trace.filter(t => (t as any)[0] === 'toast'), [['toast', 'Not saved']]);
});
