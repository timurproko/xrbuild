import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunSettings, runFieldValues, runGroupValues } from '../ui/shared/models/run-settings-state.js';

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
/** The panel as the page sees it: one app, every answer given by the test. */
function world(values: any = {}) {
  let revision = 1;
  const saved: any = { platform: 'desktop', values };
  const view = () => ({ ...structuredClone(saved), receipt: { platform: saved.platform, revision: `r${revision}` }, workingRevision: `w${revision}`, slotRevision: `s${revision}`, localRevision: `l${revision}`, libraryRevision: 'lib1' });
  const open: any[] = [], redraws: string[] = [];
  const settings = createRunSettings({ route: (id: string) => `/api/projects/${id}`, changed: (id: string) => { redraws.push(id); },
    request: (method: string, route: string, body?: any) => method === 'GET' ? Promise.resolve(view()) : new Promise((resolve, reject) => open.push({ method, route, body, resolve, reject })) });
  return { settings, open, saved, redraws, view,
    elsewhere(next: any) { Object.assign(saved, next); revision++; },
    async accept() { const { body, route, resolve } = open.shift(); revision++; if (route.endsWith('active-run-slot')) { saved.platform = body.platform; resolve({ platform: body.platform }); } else { if (body.values) saved.values = body.values; resolve(view()); } await flush(); return body; },
    async refuse(status = 409) { open.shift().reject(Object.assign(new Error('refused'), { status })); await flush(); } };
}
const fullscreen = (value: boolean) => (view: any) => runFieldValues(view, 'fullscreen', value);

test('Run preloads app/platform views without lending them admission or accepting stale responses', async () => {
  const pending = new Map<string, ReturnType<typeof Promise.withResolvers<any>>[]>();
  const active = new Map([['a', 'desktop'], ['b', 'browser']]);
  const base = (app: string, platform: string, name = `${app}:${platform}`) => ({ platform, values: { marker: name }, presets: [], choice: { kind: 'custom' }, slotRevision: 's1' });
  const sends: any[] = [];
  const settings = createRunSettings({ route: id => `/app/${id}`, preloadPlatforms: true, changed() {}, async request(method, route, body) {
    const [id, _resource, _, preview] = route.slice(5).split('/');
    if (preview) { const call = Promise.withResolvers<any>(), list = pending.get(`${id}:${preview}`) ?? []; list.push(call); pending.set(`${id}:${preview}`, list); return call.promise; }
    if (method === 'PUT') { sends.push(body); active.set(id, body.platform); return { platform: body.platform }; }
    const platform = active.get(id)!;
    return { ...base(id, platform), receipt: { platform, revision: 'active-only' } };
  } });
  await Promise.all([settings.ensure('a'), settings.ensure('b')]);
  settings.prefetch('a'); settings.prefetch('b'); settings.prefetch('a');
  assert.equal(pending.get('a:browser')?.length, 1);
  assert.equal(settings.view('a', 'browser'), null, 'a pending platform never borrows the active view');
  pending.get('b:headset')![0].resolve(base('b', 'headset'));
  pending.get('a:browser')![0].resolve(base('a', 'browser'));
  await flush();
  assert.equal(settings.view('a', 'browser').values.marker, 'a:browser');
  assert.equal(settings.view('a', 'headset'), null);
  assert.equal(settings.view('b', 'headset').values.marker, 'b:headset');
  assert.deepEqual(await settings.receipt('a'), { platform: 'desktop', revision: 'active-only' });
  await settings.platform('a', 'browser');
  assert.deepEqual(await settings.receipt('a'), { platform: 'browser', revision: 'active-only' });
  assert.equal(settings.view('a', 'desktop').values.marker, 'a:desktop');
  assert.equal('receipt' in settings.view('a', 'desktop'), false);
  // Refresh marks any previews already on the wire obsolete, even if they answer after a newer view.
  await settings.reload('a'); settings.prefetch('a');
  pending.get('a:headset')![1].resolve(base('a', 'headset', 'new'));
  pending.get('a:headset')![0].resolve(base('a', 'headset', 'late'));
  await flush();
  assert.equal(settings.view('a', 'headset').values.marker, 'new');
  assert.equal(settings.view('a').platform, 'browser');
  await assert.rejects(settings.library('a', { action: 'reorder' }, 'shown', 'desktop'), /platform changed/);
  await assert.rejects(settings.apply('a', 'x', 'shown', undefined, 'desktop'), /platform changed/);
  assert.equal(sends.length, 1, 'a late action cannot use the active platform to edit the wrong list');
});

test('edits show at once, are written one at a time over the newest revision, and the receipt waits for them', async () => {
  const w = world(); await w.settings.ensure('a');
  void w.settings.edit('a', fullscreen(true)); void w.settings.edit('a', view => runFieldValues(view, 'flat', true));
  assert.deepEqual(w.settings.view('a').values, { general: { fullscreen: true, perspective: false } });
  let receipt: any = null; void w.settings.receipt('a').then((r: any) => { receipt = r; });
  await flush(); assert.equal(w.open.length, 1); assert.equal(receipt, null);
  assert.equal((await w.accept()).revision, 'w1');
  assert.equal(receipt, null);
  assert.deepEqual(await w.accept(), { action: 'write', platform: 'desktop', revision: 'w2', values: { general: { fullscreen: true, perspective: false } } });
  assert.deepEqual(receipt, { platform: 'desktop', revision: 'r3' });
});

test('a stale edit goes back to what another page saved, and later edits start from that', async () => {
  const w = world(); await w.settings.ensure('a');
  const edit = assert.rejects(w.settings.edit('a', fullscreen(true)), /refused/);
  await flush(); w.elsewhere({ values: { general: { inputs: ['mouse'] } } }); await w.refuse(); await edit;
  assert.deepEqual(w.settings.view('a').values, { general: { inputs: ['mouse'] } });
  assert.equal(w.settings.saving('a'), false);
  void w.settings.edit('a', fullscreen(false)); await flush();
  assert.deepEqual((await w.accept()).values, { general: { inputs: ['mouse'], fullscreen: false } });
});

test('slow discovery rolls back a refused save immediately and refreshes out of band', { timeout: 3000 }, async () => {
  const staleRecovery = Promise.withResolvers<any>();
  const view = (values: any, revision: string) => ({ platform: 'desktop', values, workingRevision: revision, receipt: { platform: 'desktop', revision } });
  let saved = view({ general: { fullscreen: false } }, 'r1'), reads = 0, writes = 0;
  const refusal = Object.assign(new Error('Plugin discovery is still running.'), { status: 503, data: { details: { code: 'plugin-discovery-pending' } } });
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request(method, _route, body) {
    if (method === 'GET') return ++reads === 2 ? staleRecovery.promise : saved;
    if (++writes === 1) throw refusal;
    return saved = view(body.values, 'r2');
  } });
  await settings.ensure('sample');
  const previous = saved;
  let refused;
  const attempt = settings.edit('sample', fullscreen(true)).catch(error => { refused = error; });
  assert.equal(settings.view('sample').values.general.fullscreen, true, 'the edit is optimistic');
  try {
    await flush();
    assert.equal(reads, 2, 'the recovery read is still waiting for discovery');
    assert.equal(refused, refusal);
    assert.equal(settings.saving('sample'), false);
    assert.equal(settings.view('sample').values.general.fullscreen, false);
    const sends: string[] = [];
    const build = settings.receipt('sample').then(receipt => { sends.push(receipt.revision); });
    await flush();
    assert.deepEqual(sends, ['r1'], 'Build reaches its send boundary with the saved receipt while recovery remains stalled');
    await build;
    await settings.edit('sample', fullscreen(true));
    assert.equal(writes, 2, 'the next edit did not wait for the recovery read');
  } finally { staleRecovery.resolve(previous); await attempt; }
  await flush();
  assert.ok(reads >= 3, 'the obsolete recovery answer was replaced with a fresh read');
  assert.equal(settings.view('sample').receipt.revision, 'r2', 'a late read cannot overwrite the next save');
});

test('a passive reload cannot hold Build admission or be overwritten by an older recovery response', async () => {
  const recovery = Promise.withResolvers<any>(), refresh = Promise.withResolvers<any>();
  const view = (fullscreen: boolean, revision: string) => ({ platform: 'desktop', values: { general: { fullscreen } },
    workingRevision: revision, receipt: { platform: 'desktop', revision } });
  const old = view(false, 'r1'), saved = view(true, 'r2'), reads = [old, recovery.promise, refresh.promise];
  const refusal = Object.assign(new Error('Plugin discovery is still running.'), { status: 503, data: { details: { code: 'plugin-discovery-pending' } } });
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request(method) {
    if (method === 'GET') return reads.shift();
    throw refusal;
  } });
  await settings.ensure('sample');
  await assert.rejects(settings.edit('sample', fullscreen(true)), err => err === refusal);
  await flush();
  assert.equal(reads.length, 1, 'recovery GET started');
  const reload = settings.reload('sample');
  const sends: string[] = [];
  const build = settings.receipt('sample').then(receipt => { sends.push(receipt.revision); });
  try {
    await flush();
    assert.equal(reads.length, 0, 'normal GET is also in flight');
    assert.deepEqual(sends, ['r1'], 'Build submits the acknowledged receipt without waiting for either GET');
    refresh.resolve(saved);
    await reload;
    assert.equal(settings.view('sample').receipt.revision, 'r2');
  } finally { refresh.resolve(saved); recovery.resolve(old); await Promise.all([build, reload]); }
  await flush();
  assert.equal(settings.view('sample').values.general.fullscreen, true, 'the old recovery response cannot undo the newer reload');
  assert.equal((await settings.receipt('sample')).revision, 'r2');
  assert.deepEqual(sends, ['r1'], 'completing discovery never replays Build');
});

test('a change notification refreshes the next receipt without letting a stalled read hold admission', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const healthy = Promise.withResolvers<any>(), stalled = Promise.withResolvers<any>();
  const view = (revision: string) => ({ platform: 'desktop', values: {}, receipt: { platform: 'desktop', revision } });
  const reads = [view('r1'), healthy.promise, stalled.promise];
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request() { return reads.shift(); } });
  await settings.ensure('sample');
  const fresh = settings.reloadAll({ forReceipt: true });
  const sent: string[] = [];
  const send = () => settings.receipt('sample').then(receipt => sent.push(receipt.revision));
  const first = send();
  await flush();
  assert.deepEqual(sent, [], 'an announced change gets a chance to refresh the receipt');
  healthy.resolve(view('r2'));
  await Promise.all([fresh, first]);
  assert.deepEqual(sent, ['r2']);

  const slow = settings.reloadAll({ forReceipt: true });
  const second = send();
  try {
    await flush();
    assert.deepEqual(sent, ['r2']);
    t.mock.timers.tick(1000);
    await second;
    assert.deepEqual(sent, ['r2', 'r2'], 'the server checks the last acknowledged receipt if the read is still pending');
  } finally { stalled.resolve(view('r3')); await slow; }
  assert.equal((await settings.receipt('sample')).revision, 'r3');
  assert.deepEqual(sent, ['r2', 'r2'], 'a completed read does not replay the action');
});

test('an announced receipt is refreshed after the older passive GET fails', { timeout: 3000 }, async () => {
  const passive = Promise.withResolvers<any>(), fresh = Promise.withResolvers<any>();
  const view = (revision: string) => ({ platform: 'desktop', values: {}, receipt: { platform: 'desktop', revision } });
  const reads = [view('r1'), passive.promise, fresh.promise];
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request() { return reads.shift(); } });
  await settings.ensure('sample');
  const reload = settings.reload('sample');
  await flush();
  assert.equal(reads.length, 1, 'passive GET is in flight');
  const announced = settings.reload('sample', { forReceipt: true });
  void announced.catch(() => {});
  const receipt = settings.receipt('sample');
  passive.reject(new Error('older read failed'));
  try {
    await flush();
    assert.equal(reads.length, 0, 'the notification starts a replacement GET');
  } finally { fresh.resolve(view('r2')); await Promise.allSettled([announced, reload, receipt]); }
  assert.equal((await receipt).revision, 'r2');
  assert.equal(settings.problem('sample'), null);
});

test('a replacement GET shares the original receipt deadline and does not retry its own failure', { timeout: 3000 }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const passive = Promise.withResolvers<any>(), fresh = Promise.withResolvers<any>();
  let reads = 0;
  const requests = [{ platform: 'desktop', values: {}, receipt: { platform: 'desktop', revision: 'r1' } }, passive.promise, fresh.promise];
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request() { return requests[reads++]; } });
  await settings.ensure('sample');
  void settings.reload('sample').catch(() => {});
  await flush();
  const announced = assert.rejects(settings.reload('sample', { forReceipt: true }), /replacement read failed/);
  void announced.catch(() => {});
  void fresh.promise.catch(() => {});
  const sent: string[] = [];
  const action = settings.receipt('sample').then(receipt => sent.push(receipt.revision));
  try {
    await flush();
    t.mock.timers.tick(900);
    passive.reject(new Error('older read failed'));
    await flush();
    assert.equal(reads, 3);
    assert.deepEqual(sent, []);
    t.mock.timers.tick(100);
    await flush();
    assert.deepEqual(sent, ['r1'], 'the replacement does not reset the one-second budget');
  } finally { fresh.reject(new Error('replacement read failed')); await Promise.all([announced, action]); }
  await flush();
  assert.equal(reads, 3, 'failure without newer demand does not spin');
  assert.equal((await settings.receipt('sample')).revision, 'r1');
  assert.deepEqual(sent, ['r1'], 'failure never replays the action');
});

test('an edit of one platform is never written to the platform chosen before it was saved', async () => {
  const w = world({ general: { fullscreen: true } }); await w.settings.ensure('a');
  void w.settings.platform('a', 'browser');
  const edit = assert.rejects(w.settings.edit('a', fullscreen(false)), /platform changed/);
  await flush(); w.saved.values = {}; await w.accept(); await edit;
  assert.equal(w.open.length, 0); assert.equal(w.settings.view('a').platform, 'browser'); assert.deepEqual(w.settings.view('a').values, {});
});

test('a reload during a save waits for it, so an older answer never replaces a newer one', async () => {
  const w = world(); await w.settings.ensure('a');
  void w.settings.edit('a', fullscreen(true)); void w.settings.reload('a'); await flush();
  assert.equal(w.settings.view('a').values.general.fullscreen, true);
  await w.accept(); await flush();
  assert.deepEqual(w.settings.view('a').receipt, { platform: 'desktop', revision: 'r2' });
});

test('presets are applied by id with both revisions, never by value', async () => {
  const w = world(); await w.settings.ensure('a');
  void w.settings.apply('a', 'p-1'); await flush();
  assert.deepEqual(w.open[0].body, { action: 'apply', platform: 'desktop', revision: 'w1', presetId: 'p-1', libraryRevision: 'lib1' });
});

test('headset inputs keep the hidden ray and model choices, and one field never writes another', () => {
  let view: any = { platform: 'headset', values: { general: { handRay: false, controllerModels: 'realistic' } } };
  const step = (...inputs: string[]) => { view = { ...view, values: runFieldValues(view, 'inputs', inputs) }; return view.values.general; };
  assert.deepEqual(step('hand'), { handRay: false, controllerModels: 'realistic', inputs: ['hand'] });
  assert.deepEqual(step('controller', 'hand').inputs, ['hand', 'controller']);
  assert.deepEqual(step('controller').inputs, ['controller']);
  assert.deepEqual(step(), { handRay: false, controllerModels: 'realistic', inputs: [] });
  assert.deepEqual(step('hand', 'controller'), { handRay: false, controllerModels: 'realistic', inputs: ['hand', 'controller'] });
  assert.deepEqual(runGroupValues({ render: { antialias: 'off', renderScale: 2 } } as any, 'render', { antialias: null }), { render: { renderScale: 2 } });
  assert.deepEqual(runGroupValues({ render: { antialias: 'off' } } as any, 'render', { antialias: null }), {});
});
test('Run settings a replaced folder left are reset with the confirmation, then read again', async () => {
  const replaced = Object.assign(new Error('belong to another app'), { status: 409, data: { details: { reason: 'app-replaced' } } });
  let refuse = true;
  const sent: any[] = [];
  const settings = createRunSettings({ route: (id: string) => `/api/projects/${id}`, changed: () => {},
    request: async (method: string, route: string, body?: any) => {
      if (method === 'GET') { if (refuse) throw replaced; return { platform: 'desktop', values: {}, workingRevision: 'w1', receipt: { revision: 'r1' } }; }
      sent.push([method, route, body]); refuse = false; return { reset: ['x'], kept: [] };
    } });
  await assert.rejects(settings.ensure('a'));
  assert.equal(settings.problem('a'), replaced); assert.equal(settings.view('a'), null);
  const view = await settings.resetReplaced('a');
  assert.deepEqual(sent, [['POST', '/api/projects/a/portable-run/reset', { confirm: 'replaced-app' }]]);
  assert.equal(view.workingRevision, 'w1'); assert.equal(settings.problem('a'), null);
});

test('a partial Reset keeps its report independent of the follow-up read and app selection', async () => {
  const unreadable = new Error('one document cannot be read');
  const kept = [{ document: 'config/first.json', reason: unreadable.message }, { document: 'config/second.json', reason: 'invalid overlay' }];
  let partial = true;
  const view = { platform: 'desktop', values: {}, receipt: { revision: 'r1' } };
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request(method) {
    if (method === 'POST') return { reset: ['config/slot.json'], kept: partial ? kept : [] };
    if (partial) throw unreadable;
    return view;
  } });
  await settings.resetReplaced('a');
  assert.equal(settings.problem('a'), unreadable);
  assert.deepEqual(settings.resetKept('a'), kept);
  assert.deepEqual(settings.resetKept('b'), []);
  partial = false;
  assert.equal(await settings.resetReplaced('a'), view);
  assert.deepEqual(settings.resetKept('a'), []);
});

// Main's browser CI: a Reset pressed while an older read was under way joined that read, and its failure ended the reload
// with no read after the Reset, so Settings kept a refusal about documents the Reset had already removed.
test('a Reset during an older read reads again once that read fails', async () => {
  const replaced = Object.assign(new Error('belong to another app'), { status: 409, data: { details: { reason: 'app-replaced' } } });
  const unreadable = Object.assign(new Error('one document cannot be read'), { status: 409 });
  const older = Promise.withResolvers<any>();
  const answers = [() => older.promise, () => Promise.reject(unreadable)];
  let gets = 0;
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request(method) {
    if (method === 'POST') return { reset: ['config/slot.json'], kept: [{ document: 'config/working.json', reason: unreadable.message }] };
    return answers[gets++]();
  } });
  const first = settings.ensure('a').catch(() => {});
  await flush();
  assert.equal(gets, 1, 'the older read is under way');
  const reset = settings.resetReplaced('a');
  await flush();
  older.reject(replaced);
  await Promise.all([reset, first]);
  assert.equal(gets, 2, 'the Reset reads again after the older read fails');
  assert.equal(settings.problem('a'), unreadable, 'the refusal the Reset cleared does not come back');
});

// Main's browser CI: the older read's failure was kept while the read after the Reset was under way, so a redraw meanwhile
// showed it, and the fresh read's equal refusal then changed nothing on screen (run-settings-reset-browser.test.ts).
test('a Reset during an older read does not show that read\'s failure while the read after the Reset is under way', async () => {
  const replaced = Object.assign(new Error('belong to another app'), { status: 409, data: { details: { reason: 'app-replaced' } } });
  const unreadable = Object.assign(new Error('one document cannot be read'), { status: 409 });
  const older = Promise.withResolvers<any>(), fresh = Promise.withResolvers<any>();
  const answers = [older.promise, fresh.promise];
  let gets = 0;
  const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request(method) {
    if (method === 'POST') return { reset: ['config/slot.json'], kept: [{ document: 'config/working.json', reason: unreadable.message }] };
    return answers[gets++];
  } });
  const first = settings.ensure('a').catch(() => {});
  await flush();
  const reset = settings.resetReplaced('a');
  await flush();
  older.reject(replaced);
  await flush();
  assert.equal(gets, 2, 'the read after the Reset is under way');
  assert.equal(settings.problem('a'), null, 'the refusal the Reset cleared does not show meanwhile');
  fresh.reject(unreadable);
  await Promise.all([reset, first]);
});

// A change notice that arrived while an app's first read was under way started no read, so the page kept the settings and
// receipt from before the change, and the next Run or Build presented that receipt for the panel to refuse.
for (const [notice, announce] of [
  ['A notice for every app', (settings: any) => settings.reloadAll({ forReceipt: true })],
  ['A notice for this app', (settings: any) => settings.refresh('a', { forReceipt: true })],
] as const) {
  test(`${notice} during the app's first read reads again once that read answers`, { timeout: 3000 }, async () => {
    const view = (fullscreen: boolean, revision: string) => ({ platform: 'desktop', values: { general: { fullscreen } },
      workingRevision: `w-${revision}`, receipt: { platform: 'desktop', revision } });
    const beforeChange = Promise.withResolvers<any>();
    const answers = [() => beforeChange.promise, async () => view(true, 'r2')];
    let gets = 0;
    const settings = createRunSettings({ route: id => `/api/projects/${id}`, changed() {}, async request() { return answers[gets++](); } });
    const first = settings.ensure('a');
    await flush();
    assert.equal(gets, 1, 'the first read is under way');
    const announced = announce(settings);
    beforeChange.resolve(view(false, 'r1'));
    await Promise.all([first, announced]);
    assert.equal(gets, 2, 'the notice reads again after the first read answers');
    assert.equal(settings.view('a').values.general.fullscreen, true, 'the page shows the settings saved after the change');
    assert.equal((await settings.receipt('a')).revision, 'r2', 'Run and Build present the receipt of the saved change');
  });
}
