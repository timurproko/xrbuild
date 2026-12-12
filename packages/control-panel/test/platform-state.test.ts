// Pure platform state: shared selected slot, surface switches, Run pins, platform writes and the shared slot order.
// Inputs are deep-frozen to catch mutation; expected states and effects are literals, never computed by the model.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPlatformOrder, createPlatformSaves, createPlatformSelection, legacySurfaceChoiceKey, platformOrderReducer, platformSaveReducer,
  platformSelectionReducer, platformSlotKey, projectSurface, runPlatformChoice, sharedPlatformSlot, slotChoice, surfacePlatformChoice,
} from '../ui/platform-state.js';
import { platformOrderFor, platformSlotsAfterDrop } from '../ui/platform-order.js';

const freeze = <T>(v: T): T => { if (v && typeof v === 'object') { for (const k of Object.keys(v)) freeze((v as any)[k]); Object.freeze(v); } return v; };
const SLOT = 'panel.platformSlot.a';
const project = (over: any = {}) => freeze({ id: 'a', kind: 'app', current: 'host:', publishShown: true, headsetChoices: ['webxr:headset'],
  options: { display: ['host:', 'webxr:'], build: ['host:', 'host:station', 'webxr:headset'] }, ...over });
const render = { type: 'render', projectId: 'a' };
const set = (key: string, value: string) => ({ type: 'storage-set', key, value });
const save = (choice: string, request: string, projectId = 'a') => ({ type: 'save-platform', projectId, choice, request });

/** Runs events against frozen state, applying storage effects to a frozen snapshot like the adapter would. */
function selection(storage: Record<string, string> = {}) {
  let state = freeze(createPlatformSelection()), store = freeze({ ...storage });
  return {
    get state() { return state; }, get storage() { return store; },
    send(event: any, context: any = {}) {
      const result = platformSelectionReducer(state, freeze(event), freeze({ storage: store, ...context }));
      state = freeze(result.state);
      const next: Record<string, string> = { ...store };
      for (const effect of result.effects) {
        if (effect.type === 'storage-set') next[effect.key] = effect.value;
        if (effect.type === 'storage-remove') delete next[effect.key];
      }
      store = freeze(next);
      return result.effects;
    },
  };
}

test('shared slot reads the stored slot, else old per-surface choices Run first then Build, never writing them', () => {
  const rows: [string, Record<string, string>, string | null][] = [
    ['nothing stored', {}, null],
    ['stored slot', { [SLOT]: 'headset', [legacySurfaceChoiceKey('display', 'a')]: 'webxr:' }, 'headset'],
    ['unknown stored slot falls back to old keys', { [SLOT]: 'gone', [legacySurfaceChoiceKey('build', 'a')]: 'host:station' }, 'alt'],
    ['Run old key before Build', { 'panel.surfaceChoice.display.a': 'host:', 'panel.surfaceChoice.build.a': 'webxr:headset' }, 'desktop'],
    ['Build old key when Run has none', { 'panel.surfaceChoice.build.a': 'webxr:headset' }, 'headset'],
    ['unmapped Run old key gives way to Build', { 'panel.surfaceChoice.display.a': 'webxr:unknown', 'panel.surfaceChoice.build.a': 'host:station' }, 'alt'],
    ['old key of a surface reads that surface', { 'panel.surfaceChoice.display.a': 'host:station' }, null],
    ['prototype names are not slots', { [SLOT]: 'constructor' }, null],
  ];
  for (const [name, storage, slot] of rows) assert.equal(sharedPlatformSlot(freeze(storage), 'a'), slot, name);
  const legacy = freeze({ 'panel.surfaceChoice.display.a': 'webxr:' });
  assert.deepEqual(['display', 'build', 'publish'].map(surface => slotChoice(legacy, 'a', surface)), ['webxr:', 'host:station', 'webxr:']);
  assert.equal(slotChoice(freeze({}), 'a', 'build'), null);
});

test('a press on legacy data rolls back by removing the new key and leaves the old keys alone', () => {
  const s = selection({ 'panel.surfaceChoice.display.pref-a': 'webxr:' });
  assert.deepEqual(s.send({ type: 'platform-press', projectId: 'a', preferenceId: 'pref-a', surface: 'display', choice: 'host:', request: 'p1' }),
    [set('panel.platformSlot.pref-a', 'desktop'), save('host:', 'p1')]);
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'p1', saved: false }), [{ type: 'storage-remove', key: 'panel.platformSlot.pref-a' }, render]);
  assert.deepEqual(s.storage, { 'panel.surfaceChoice.display.pref-a': 'webxr:' });
  assert.equal(sharedPlatformSlot(s.storage, 'pref-a'), 'alt');
});

test('the surface shown follows a pin, then a fitting stored tab, then the app platform', () => {
  const rows: [string, any, Record<string, string>, any, string][] = [
    ['pin wins', {}, { 'panel.surface': 'display' }, { surface: 'build' }, 'build'],
    ['publish when shown', {}, { 'panel.surface': 'publish' }, null, 'publish'],
    ['publish needs the tab', { publishShown: false }, { 'panel.surface': 'publish' }, null, 'display'],
    ['publish needs an app', { kind: 'library' }, { 'panel.surface': 'publish' }, null, 'display'],
    ['locked Build stays', { current: 'webxr:', componentsPending: true }, { 'panel.surface': 'build' }, null, 'build'],
    ['stored Build fits', {}, { 'panel.surface': 'build' }, null, 'build'],
    ['stored Build does not fit Browser', { current: 'webxr:' }, { 'panel.surface': 'build' }, null, 'display'],
    ['stored Run does not fit Station', { current: 'host:station' }, { 'panel.surface': 'display' }, null, 'build'],
    ['per-project old key', { current: 'host:station' }, { 'panel.surface.a': 'build' }, null, 'build'],
    ['nothing fits', { current: 'x' }, {}, null, 'display'],
  ];
  for (const [name, over, storage, pin, surface] of rows) assert.equal(projectSurface(project(over), freeze(storage), pin && freeze(pin)), surface, name);
});

test('a surface lacking the slot platform shows its first option without writing the slot', () => {
  const s = selection({ [SLOT]: 'headset', 'panel.surface': 'build' });
  const p = project({ current: 'webxr:headset' });
  assert.equal(surfacePlatformChoice(p, s.storage, 'display'), 'host:');
  assert.deepEqual(s.send({ type: 'surface-switch', projectId: 'a', surface: 'display', request: 's1' }, { project: p }),
    [set('panel.surface', 'display'), save('host:', 's1')]);
  assert.deepEqual(s.storage, { [SLOT]: 'headset', 'panel.surface': 'display' });
  assert.equal(slotChoice(s.storage, 'a', 'build'), 'webxr:headset', 'Build still shows the slot platform');
  assert.deepEqual(s.send({ type: 'platform-settled', request: 's1', saved: 'host:' }), [render]);
  const fresh = selection({});
  assert.deepEqual(fresh.send({ type: 'surface-switch', projectId: 'a', surface: 'build', request: 's2' }, { project: project({ current: 'host:' }) }),
    [set('panel.surface', 'build'), render], 'no slot: the app platform if offered, no save');
  assert.deepEqual(fresh.send({ type: 'surface-switch', projectId: 'a', surface: 'build', request: 's3' }, { project: project({ options: { display: ['host:'], build: [] } }) }), [],
    'a surface with no platforms changes nothing but still counts as a switch');
  assert.equal(fresh.state.projects.a.switches, 2);
  assert.deepEqual(fresh.send({ type: 'surface-switch', projectId: 'a', surface: 'build', request: 's4' }, { project: project({ current: 'webxr:', componentsPending: true }) }),
    [set('panel.surface', 'build'), render], 'locked Build keeps the app platform');
  assert.deepEqual(fresh.send({ type: 'surface-switch', projectId: 'a', surface: 'publish', request: 's5' }, { project: project({ publishShown: false }) }), []);
});

test('a switch whose own save fails restores the previous tab and rethrows', () => {
  const error = new Error('down');
  for (const [previous, restore] of [['display', set('panel.surface', 'display')], [null, { type: 'storage-remove', key: 'panel.surface' }]] as const) {
    const s = selection({ [SLOT]: 'alt', ...(previous ? { 'panel.surface': previous } : {}) });
    assert.deepEqual(s.send({ type: 'surface-switch', projectId: 'a', surface: 'build', request: 's1' }, { project: project() }),
      [set('panel.surface', 'build'), save('host:station', 's1')]);
    assert.deepEqual(s.send({ type: 'platform-settled', request: 's1', saved: false, error }), [restore, render, { type: 'raise', error }]);
  }
});

// Presses x surface switches x settlements: only the latest press owns rollback, and a switch never becomes a press.
const SWITCHES = [
  { name: 'none', storage: { [SLOT]: 'desktop', 'panel.surface': 'display' }, press: ['display', 'webxr:'], to: null, effects: [] },
  { name: 'Run->Build', storage: { [SLOT]: 'desktop', 'panel.surface': 'display' }, press: ['display', 'webxr:'], to: 'build', current: 'webxr:',
    effects: [set('panel.surface', 'build'), save('host:station', 's1')] },
  { name: 'Build->Run', storage: { [SLOT]: 'desktop', 'panel.surface': 'build' }, press: ['build', 'host:station'], to: 'display', current: 'host:station',
    effects: [set('panel.surface', 'display'), save('webxr:', 's1')] },
  { name: 'Publish', storage: { [SLOT]: 'desktop', 'panel.surface': 'display' }, press: ['display', 'webxr:'], to: 'publish', current: 'webxr:',
    effects: [set('panel.surface', 'publish'), render] },
] as const;
const error = new Error('500');
const SETTLEMENTS = [
  { name: 'saved its own choice', settle: (own: string) => ({ saved: own }), effects: () => [] },
  { name: 'saved a different choice', settle: () => ({ saved: 'host:' }), effects: (switched: boolean) => switched ? [] : [set(SLOT, 'desktop'), render] },
  { name: 'refused (400/409): false', settle: () => ({ saved: false }), effects: () => [set(SLOT, 'desktop'), render] },
  { name: 'thrown error', settle: () => ({ saved: false, error }), effects: () => [set(SLOT, 'desktop'), render, { type: 'raise', error }] },
];
for (const row of SWITCHES) for (const outcome of SETTLEMENTS) {
  test(`press, switch ${row.name}, ${outcome.name}`, () => {
    const s = selection(row.storage);
    const [surface, choice] = row.press;
    assert.deepEqual(s.send({ type: 'platform-press', projectId: 'a', surface, choice, request: 'p1' }), [set(SLOT, 'alt'), save(choice, 'p1')]);
    if (row.to) assert.deepEqual(s.send({ type: 'surface-switch', projectId: 'a', surface: row.to, request: 's1' }, { project: project({ current: row.current }) }), row.effects);
    assert.deepEqual(s.send({ type: 'platform-settled', request: 'p1', ...outcome.settle(choice) }), outcome.effects(!!row.to));
    assert.deepEqual(s.state.projects.a, { latestPress: 'p1', switches: row.to ? 1 : 0, hasConfirmed: false, confirmed: null });
    assert.equal(s.state.requests.p1, undefined);
  });
}

test('an older failure never undoes a newer press; an earlier press saved becomes the rollback target', () => {
  const s = selection({ [SLOT]: 'desktop' });
  s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p1' });
  assert.deepEqual(s.send({ type: 'platform-press', projectId: 'a', surface: 'build', choice: 'webxr:headset', request: 'p2' }), [set(SLOT, 'headset'), save('webxr:headset', 'p2')]);
  assert.equal(s.state.projects.a.confirmed, 'desktop', 'the slot before the first pending press');
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'p1', saved: 'webxr:' }), []);
  assert.equal(s.state.projects.a.confirmed, 'alt');
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'p2', saved: false }), [set(SLOT, 'alt'), render]);

  const t = selection({ [SLOT]: 'desktop' });
  t.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p1' });
  t.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'host:', request: 'p2' });
  assert.deepEqual(t.send({ type: 'platform-settled', request: 'p1', saved: false, error }), [{ type: 'raise', error }], 'older failure keeps the newer slot');
  assert.equal(t.state.projects.a.confirmed, 'desktop');
  assert.deepEqual(t.send({ type: 'platform-settled', request: 'p2', saved: 'host:' }), []);
  assert.deepEqual(t.storage, { [SLOT]: 'desktop' });
  assert.deepEqual(t.send({ type: 'platform-settled', request: 'p2', saved: false }), [], 'a settled request settles once');
});

test('a failed press followed by a surface switch still rolls back, even after the switch save lands', () => {
  const s = selection({ [SLOT]: 'desktop', 'panel.surface': 'display' });
  s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p1' });
  s.send({ type: 'surface-switch', projectId: 'a', surface: 'build', request: 's1' }, { project: project({ current: 'webxr:' }) });
  assert.deepEqual(s.send({ type: 'platform-settled', request: 's1', saved: 'host:station' }), [render], 'a switch save is not a press');
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'p1', saved: false }), [set(SLOT, 'desktop'), render]);
  assert.deepEqual(s.storage, { [SLOT]: 'desktop', 'panel.surface': 'build' });
});

test('independent projects keep their own presses, switches and rollback', () => {
  const s = selection({ [SLOT]: 'desktop', 'panel.platformSlot.b': 'headset' });
  s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'a1' });
  assert.deepEqual(s.send({ type: 'platform-press', projectId: 'b', surface: 'display', choice: 'host:', request: 'b1' }), [set('panel.platformSlot.b', 'desktop'), save('host:', 'b1', 'b')]);
  s.send({ type: 'surface-switch', projectId: 'b', surface: 'publish', request: 'bs' }, { project: project({ id: 'b', current: 'host:' }) });
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'a1', saved: false }), [set(SLOT, 'desktop'), render]);
  assert.deepEqual(s.state.projects.b, { latestPress: 'b1', switches: 1, hasConfirmed: true, confirmed: 'headset' });
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'b1', saved: 'webxr:' }), [], 'switched since: a different saved choice keeps the slot');
  assert.deepEqual(s.storage, { [SLOT]: 'desktop', 'panel.platformSlot.b': 'desktop', 'panel.surface': 'publish' });
});

test('Run from Build pins the tab through starting, running and queued jobs, then Build gets its own platform back', () => {
  const s = selection({ [SLOT]: 'alt', 'panel.surface': 'build' });
  const station = project({ current: 'host:station' });
  assert.equal(runPlatformChoice(station, s.storage, 'build'), 'webxr:');
  assert.deepEqual(s.send({ type: 'run-press', projectId: 'a', pin: 'pin1', request: 'r1' }, { project: station }), [save('webxr:', 'r1')]);
  assert.deepEqual(s.state.pins.a, { id: 'pin1', surface: 'build', choice: 'host:station', starting: true, releasing: false });
  assert.equal(projectSurface(project({ current: 'webxr:' }), s.storage, s.state.pins.a), 'build', 'the pin holds the tab on the Run platform');
  const browser = { a: project({ current: 'webxr:' }) }, idle = { phase: 'idle', projectId: 'a' };
  assert.deepEqual(s.send({ type: 'release-pins' }, { run: null, jobs: [], projects: browser }), [], 'starting holds the pin');
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'r1', saved: 'webxr:' }), []);
  assert.deepEqual(s.send({ type: 'run-started', projectId: 'a', pin: 'pin1' }, { run: { phase: 'running', projectId: 'a' }, jobs: [], projects: browser }), []);
  assert.equal(s.state.pins.a.starting, false);
  for (const jobs of [[{ kind: 'run', projectId: 'a', state: 'queued' }], [{ kind: 'preview-run', projectId: 'a', state: 'running' }]]) {
    assert.deepEqual(s.send({ type: 'release-pins' }, { run: idle, jobs, projects: browser }), [], 'a queued or running run job holds the pin');
  }
  assert.deepEqual(s.send({ type: 'release-pins' }, { run: { phase: 'running', projectId: 'a' }, jobs: [], projects: browser }), []);
  assert.deepEqual(s.send({ type: 'release-pins' }, { run: idle, jobs: [{ kind: 'run', projectId: 'a', state: 'done' }, { kind: 'run', projectId: 'b', state: 'queued' }], projects: browser }),
    [save('host:station', 'pin1')]);
  assert.equal(s.state.pins.a.releasing, true);
  assert.deepEqual(s.send({ type: 'release-pins' }, { run: idle, jobs: [], projects: browser }), [], 'a releasing pin is not released twice');
  assert.deepEqual(s.send({ type: 'platform-settled', request: 'pin1', saved: 'host:station' }), [render]);
  assert.deepEqual(s.state.pins, {});
});

test('pins: Run tab runs unpinned, Build already on its platform releases at once, Publish keeps Headset off, a tab choice ends the pin', () => {
  const s = selection({ [SLOT]: 'alt', 'panel.surface': 'display' });
  assert.deepEqual(s.send({ type: 'run-press', projectId: 'a', pin: 'x', request: 'r0' }, { project: project({ current: 'webxr:' }) }), []);
  assert.deepEqual(s.state.pins, {});
  const packaged = project({ current: 'webxr:headset', packagedHeadset: true, options: { display: ['host:', 'webxr:headset'], build: ['webxr:headset'] } });
  const pub = freeze({ 'panel.surface': 'publish' });
  assert.equal(runPlatformChoice(packaged, pub, 'publish'), 'host:', 'Publish never takes a Headset');
  assert.equal(runPlatformChoice(packaged, freeze({ [SLOT]: 'headset' }), 'display'), 'webxr:headset', 'a packaged Headset is saved again to run from source');
  assert.equal(runPlatformChoice(packaged, pub, 'display'), 'host:', 'no slot: the first Run platform');
  const b = selection({ 'panel.surface': 'build' });
  b.send({ type: 'run-press', projectId: 'a', pin: 'pin1', request: 'r1' }, { project: project({ current: 'host:station' }) });
  assert.deepEqual(b.send({ type: 'run-started', projectId: 'a', pin: 'pin1' }, { run: null, jobs: [], projects: { a: project({ current: 'host:station' }) } }), [render]);
  assert.deepEqual(b.state.pins, {});
  b.send({ type: 'run-press', projectId: 'a', pin: 'pin2', request: 'r2' }, { project: project({ current: 'host:station' }) });
  b.send({ type: 'surface-switch', projectId: 'a', surface: 'publish', request: 's1' }, { project: project({ current: 'host:' }) });
  assert.deepEqual(b.state.pins, {}, 'choosing a tab ends the pin');
});

// ---- Platform writes ----

function saves() {
  let state = freeze(createPlatformSaves());
  return { get state() { return state; }, send(event: any, context: any = {}) { const r = platformSaveReducer(state, freeze(event), freeze(context)); state = freeze(r.state); return r.effects; } };
}
const preview = (choice: string) => ({ type: 'preview-platform', projectId: 'a', choice });
const write = (choice: string) => ({ type: 'write-platform', projectId: 'a', choice });
const settle = (request: string, saved: string | false, err?: unknown) => err ? { type: 'settle', request, saved, error: err } : { type: 'settle', request, saved };
const done = [{ type: 'refresh-package-setup', projectId: 'a' }, render];

test('platform writes: one at a time, the latest queued choice wins and carries every queued press', () => {
  const w = saves();
  assert.deepEqual(w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' }), [preview('webxr:'), write('webxr:')]);
  assert.deepEqual(w.send({ type: 'save-request', projectId: 'a', choice: 'host:station', request: 'p2' }), [preview('host:station')]);
  assert.deepEqual(w.send({ type: 'save-request', projectId: 'a', choice: 'host:', request: 'p3' }), [preview('host:')]);
  assert.deepEqual(w.send({ type: 'save-written', projectId: 'a' }), [settle('p1', 'webxr:'), preview('host:'), write('host:')]);
  assert.deepEqual(w.send({ type: 'save-written', projectId: 'a' }), [settle('p2', 'host:'), settle('p3', 'host:'), ...done]);
  assert.deepEqual(w.state, { writes: {} });
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'q1' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'q2' });
  assert.deepEqual(w.send({ type: 'save-written', projectId: 'a' }), [settle('q1', 'webxr:'), settle('q2', 'webxr:'), ...done], 'a queued same choice settles with it');
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'g1' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'host:', request: 'g2' });
  assert.deepEqual(w.send({ type: 'save-written', projectId: 'a' }, { projectExists: false }), [settle('g1', 'webxr:'), settle('g2', false)], 'a vanished project drops the queued choice');
});

test('platform write failures: 409 rebases to the latest choice, refusals settle false, own errors reject', () => {
  const fail = new Error('server');
  const rows: [string, any[], any[]][] = [
    ['409 rebase success', [{ type: 'save-failed', status: 409, error: fail }, { type: 'rebase-settled' }],
      [settle('p1', 'host:'), settle('p2', 'host:'), ...done]],
    ['409 rebase refused', [{ type: 'save-failed', status: 409, error: fail }, { type: 'rebase-settled', status: 409, error: fail }],
      [settle('p2', false), { type: 'reload-projects' }, settle('p1', false)]],
    ['409 needing confirmation', [{ type: 'save-failed', status: 409, needsConfirm: true, error: fail }],
      [settle('p2', false), { type: 'reload-projects' }, settle('p1', false)]],
    ['400 fields', [{ type: 'save-failed', status: 400, fields: [{ field: 'platform', message: 'no' }], error: fail }],
      [settle('p2', false), { type: 'restore-project', projectId: 'a' }, { type: 'field-errors', fields: [{ field: 'platform', message: 'no' }] }, settle('p1', false)]],
    ['500', [{ type: 'save-failed', status: 500, error: fail }], [settle('p2', false), { type: 'restore-project', projectId: 'a' }, settle('p1', false, fail)]],
    ['rebase thrown', [{ type: 'save-failed', status: 409, error: fail }, { type: 'rebase-settled', error: fail }],
      [settle('p2', false), { type: 'restore-project', projectId: 'a' }, settle('p1', false, fail)]],
  ];
  for (const [name, events, expected] of rows) {
    const w = saves();
    w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' });
    w.send({ type: 'save-request', projectId: 'a', choice: 'host:', request: 'p2' });
    let effects: any[] = [];
    for (const event of events) effects = w.send({ projectId: 'a', ...event });
    if (events.length > 1) assert.equal(events[0].status, 409);
    assert.deepEqual(effects, expected, name);
    assert.deepEqual(w.state, { writes: {} }, name);
  }
  const w = saves();
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' });
  assert.deepEqual(w.send({ type: 'save-failed', projectId: 'a', status: 409, error: fail }), [{ type: 'rebase-platform', projectId: 'a', choice: 'webxr:' }]);
});

test('a 409 rebase saving the press choice keeps its slot; a refused one rolls it back', () => {
  for (const [rebase, expected] of [[{}, []], [{ status: 409, error: new Error('conflict') }, [set(SLOT, 'desktop'), render]]] as const) {
    const s = selection({ [SLOT]: 'desktop' }), w = saves();
    const [, savePress] = s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p1' });
    w.send({ type: 'save-request', projectId: 'a', choice: (savePress as any).choice, request: 'p1' });
    w.send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') });
    const settled = w.send({ type: 'rebase-settled', projectId: 'a', ...rebase }).find((e: any) => e.type === 'settle') as any;
    assert.deepEqual(s.send({ type: 'platform-settled', request: settled.request, saved: settled.saved, error: settled.error }), expected);
  }
});

// Review CP3-B1: a press arriving while a 409 rebase is pending is newer intent: the rebase settles only the presses
// it carried, then the newer choice is written, never reported as saved by the older rebase.
test('a press during a 409 rebase is written after it, not settled by it', () => {
  const w = saves();
  assert.deepEqual(w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' }), [preview('webxr:'), write('webxr:')]);
  assert.deepEqual(w.send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') }), [{ type: 'rebase-platform', projectId: 'a', choice: 'webxr:' }]);
  assert.deepEqual(w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:headset', request: 'p2' }), [preview('webxr:headset')]);
  assert.deepEqual(w.send({ type: 'rebase-settled', projectId: 'a' }), [settle('p1', 'webxr:'), preview('webxr:headset'), write('webxr:headset')]);
  assert.deepEqual(w.send({ type: 'save-written', projectId: 'a' }), [settle('p2', 'webxr:headset'), ...done]);
  assert.deepEqual(w.state, { writes: {} });
  // The same choice pressed again during the rebase is saved by it; a failed rebase refuses both.
  const same = saves();
  same.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' });
  same.send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') });
  same.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p2' });
  assert.deepEqual(same.send({ type: 'rebase-settled', projectId: 'a' }), [settle('p1', 'webxr:'), settle('p2', 'webxr:'), ...done]);
  const failed = saves(), conflict = new Error('conflict');
  failed.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' });
  failed.send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') });
  failed.send({ type: 'save-request', projectId: 'a', choice: 'webxr:headset', request: 'p2' });
  assert.deepEqual(failed.send({ type: 'rebase-settled', projectId: 'a', status: 409, error: conflict }), [settle('p2', false), { type: 'reload-projects' }, settle('p1', false)]);
});
test('with a surface switch after it, the slot follows the newer press saved after the rebase', () => {
  const s = selection({ [SLOT]: 'desktop' }), w = saves();
  const settleBoth = (effects: any[]) => effects.filter(e => e.type === 'settle').flatMap(e => s.send({ type: 'platform-settled', request: e.request, saved: e.saved, error: e.error }));
  s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p1' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:', request: 'p1' });
  w.send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') });
  s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:headset', request: 'p2' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:headset', request: 'p2' });
  s.send({ type: 'surface-switch', projectId: 'a', surface: 'build' }, { project: project({ current: 'webxr:' }) });
  settleBoth(w.send({ type: 'rebase-settled', projectId: 'a' }));
  settleBoth(w.send({ type: 'save-written', projectId: 'a' }));
  assert.equal(s.storage[SLOT], 'headset');
});

// ---- Order ----

function order(layout: any) {
  let state = freeze(createPlatformOrder(layout));
  return { get state() { return state; }, set state(v) { state = freeze(v); }, send(event: any) { const r = platformOrderReducer(state, freeze(event)); state = freeze(r.state); return r.effects; } };
}
const LAYOUT = { revision: 1, sections: ['s'], platformSlots: ['desktop', 'alt', 'headset'] };
const orgRev = (revision: number) => ({ type: 'organization-revision', revision });
const sync = { type: 'sync-order' };

test('two quick cross-surface drags write in turn, each with the revision current when it starts', () => {
  const o = order(LAYOUT);
  const first = platformSlotsAfterDrop(o.state.layout, ['webxr:', 'host:', 'webxr:headset'], 'run');
  assert.deepEqual(o.send({ type: 'order-drop', slots: first }), [sync, { type: 'write-order', slots: ['alt', 'desktop', 'headset'], revision: 1, sequence: 1 }]);
  const second = platformSlotsAfterDrop(o.state.layout, ['webxr:headset', 'host:station', 'host:'], 'build');
  assert.deepEqual(o.send({ type: 'order-drop', slots: second }), [sync]);
  assert.deepEqual(o.state.layout.platformSlots, ['headset', 'alt', 'desktop']);
  assert.deepEqual(o.state.confirmed, ['desktop', 'alt', 'headset']);
  assert.deepEqual(o.send({ type: 'order-write-acked', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } }),
    [orgRev(2), { type: 'write-order', slots: ['headset', 'alt', 'desktop'], revision: 2, sequence: 2 }]);
  assert.deepEqual(o.state.layout.platformSlots, ['headset', 'alt', 'desktop'], 'an older ACK does not replace the newer drag');
  assert.deepEqual(o.send({ type: 'order-write-acked', saved: { revision: 3, platformSlots: ['headset', 'alt', 'desktop'] } }), [orgRev(3)]);
  assert.deepEqual(o.state, { layout: { revision: 3, sections: ['s'], platformSlots: ['headset', 'alt', 'desktop'] }, confirmed: ['headset', 'alt', 'desktop'],
    pending: 0, sequence: 2, epoch: 4, deferred: null, receipts: [2, 3], queue: [], inFlight: null });
  assert.deepEqual(o.send({ type: 'order-write-acked', saved: { revision: 9, platformSlots: [] } }), [], 'a stale reply with nothing in flight is ignored');
});

test('a stale first reply recovers the saved order and the queued drag still writes on top of it', () => {
  const o = order(LAYOUT);
  o.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  o.send({ type: 'order-drop', slots: ['headset', 'alt', 'desktop'] });
  assert.deepEqual(o.send({ type: 'order-write-failed', error: { message: 'Changed elsewhere' } }), [{ type: 'read-order' }]);
  assert.deepEqual(o.send({ type: 'order-read-settled', saved: { revision: 5, platformSlots: ['desktop', 'headset', 'alt'] } }),
    [orgRev(5), { type: 'toast', toast: { id: 'platform-order-save', title: 'Not saved', message: 'Changed elsewhere', tone: 'err' } },
      { type: 'write-order', slots: ['headset', 'alt', 'desktop'], revision: 5, sequence: 2 }]);
  assert.deepEqual(o.state.layout.platformSlots, ['headset', 'alt', 'desktop'], 'the newer drag stays shown');
  o.send({ type: 'order-write-acked', saved: { revision: 6, platformSlots: ['headset', 'alt', 'desktop'] } });
  assert.deepEqual([o.state.pending, o.state.receipts, o.state.layout.revision], [0, [6], 6]);
});

test('a failed last drag rolls back on both surfaces, also when the recovery read is offline', () => {
  for (const saved of [{ revision: 1, platformSlots: ['desktop', 'alt', 'headset'] }, undefined]) {
    const o = order(LAYOUT);
    o.send({ type: 'order-drop', slots: ['headset', 'desktop', 'alt'] });
    o.send({ type: 'order-write-failed', error: { message: 'down' } });
    const toast = { type: 'toast', toast: { id: 'platform-order-save', title: 'Not saved', message: 'down', tone: 'err' } };
    assert.deepEqual(o.send({ type: 'order-read-settled', saved }), saved ? [orgRev(1), sync, toast] : [sync, toast]);
    assert.deepEqual(platformOrderFor(o.state.layout, 'display'), ['host:', 'webxr:', 'webxr:headset']);
    assert.deepEqual(platformOrderFor(o.state.layout, 'build'), ['host:', 'host:station', 'webxr:headset']);
    assert.equal(o.state.pending, 0);
  }
});

test('incoming layouts: deferred while writing, applied only when not our own receipt', () => {
  const own = order(LAYOUT);
  own.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  assert.deepEqual(own.send({ type: 'order-incoming', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } }), []);
  assert.deepEqual(own.send({ type: 'order-write-acked', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } }), [orgRev(2)]);
  assert.equal(own.state.deferred, null);
  assert.deepEqual(own.send({ type: 'order-incoming', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } }), [], 'our own echo');
  const other = order(LAYOUT);
  other.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  other.send({ type: 'order-incoming', saved: { revision: 7, platformSlots: ['headset', 'desktop', 'alt'] } });
  assert.deepEqual(other.send({ type: 'order-write-acked', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } }), [orgRev(2), orgRev(7), sync]);
  assert.deepEqual(other.state.layout, { revision: 7, sections: ['s'], platformSlots: ['headset', 'desktop', 'alt'] });
  assert.deepEqual(other.send({ type: 'order-incoming', saved: { revision: 8, platformSlots: ['desktop', 'alt', 'headset'] } }), [orgRev(8), sync]);
  assert.deepEqual(other.state.layout.platformSlots, ['desktop', 'alt', 'headset']);
});

test('receipts stay bounded at 64, oldest first out', () => {
  const o = order(LAYOUT);
  o.state = { ...o.state, receipts: Array.from({ length: 64 }, (_, i) => i + 100) };
  o.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  o.send({ type: 'order-write-acked', saved: { revision: 164, platformSlots: ['alt', 'desktop', 'headset'] } });
  assert.equal(o.state.receipts.length, 64);
  assert.deepEqual([o.state.receipts[0], o.state.receipts[63]], [101, 164]);
});

test('a no-op drop writes nothing; old arrays and absent slots are preserved', () => {
  const o = order({ revision: 4, platformOrders: { run: ['host:', 'webxr:headset', 'webxr:'] } });
  const before = o.state;
  assert.deepEqual(o.send({ type: 'order-drop', slots: ['desktop', 'headset', 'alt'] }), [sync]);
  assert.equal(o.state, before, 'state unchanged, no write');
  const p = order(LAYOUT);
  const slots = platformSlotsAfterDrop(p.state.layout, ['host:station', 'host:'], 'build');
  assert.deepEqual(slots, ['alt', 'desktop', 'headset'], 'Headset absent from Build keeps its slot');
  assert.deepEqual(p.send({ type: 'order-drop', slots }), [sync, { type: 'write-order', slots: ['alt', 'desktop', 'headset'], revision: 1, sequence: 1 }]);
});

test('a projects load keeps local slots while writing or after a newer order, otherwise takes the incoming layout', () => {
  const incoming = { revision: 9, sections: ['t'], platformOrder: ['webxr:headset'] };
  const o = order(LAYOUT);
  const epoch = o.state.epoch;
  assert.deepEqual(o.send({ type: 'projects-loaded', layout: incoming, epoch }), []);
  assert.deepEqual(o.state.layout, incoming);
  const p = order(LAYOUT);
  const started = p.state.epoch;
  p.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  assert.deepEqual(p.send({ type: 'projects-loaded', layout: incoming, epoch: started }), [orgRev(1)]);
  assert.deepEqual(p.state.layout, { revision: 1, sections: ['t'], platformSlots: ['alt', 'desktop', 'headset'] });
  p.send({ type: 'order-write-acked', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } });
  assert.deepEqual(p.send({ type: 'projects-loaded', layout: incoming, epoch: started }), [orgRev(2)], 'a load begun before the ACK keeps it');
  assert.deepEqual(p.send({ type: 'projects-loaded', layout: null, epoch: p.state.epoch }), []);
  assert.deepEqual(p.state.layout, { sections: [] });
});

test('order and selection are distinct state: a drop touches no project slot, a press no order', () => {
  const s = selection({ [SLOT]: 'desktop' }), o = order(LAYOUT);
  s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice: 'webxr:', request: 'p1' });
  o.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  assert.deepEqual(Object.keys(o.state).sort(), ['confirmed', 'deferred', 'epoch', 'inFlight', 'layout', 'pending', 'queue', 'receipts', 'sequence']);
  assert.deepEqual(Object.keys(s.state).sort(), ['pins', 'projects', 'requests']);
  assert.deepEqual(s.storage, { [SLOT]: 'alt' });
});

// ---- Migration audit (task 3.6): platform-slot-rollback-, platform-slot-sync-, platform-switch- and run-keeps-tab-browser ----

test('each shared slot shows its platform on every surface (platform-slot-sync)', () => {
  const rows: [string, (string | null)[]][] = [['desktop', ['host:', 'host:', 'host:']], ['alt', ['webxr:', 'host:station', 'webxr:']], ['headset', ['webxr:headset', 'webxr:headset', 'webxr:headset']]];
  for (const [slot, choices] of rows) assert.deepEqual(['display', 'build', 'publish'].map(surface => slotChoice(freeze({ [SLOT]: slot }), 'a', surface)), choices, slot);
});

// The browser matrix: 1-3 queued presses (each ending on Headset), with or without a switch to Build, the first or the
// last write failing with 500, 409 (the rebase fails too) or 400. Expected, from the browser test: the first write
// failing keeps the original platform and slot; only the queued write failing keeps press 1's; returning to Run saves it.
const ROLLBACK_SLOT: Record<string, string> = { 'host:': 'desktop', 'webxr:': 'alt', 'webxr:headset': 'headset' };
const ROLLBACK_PRESSES = [['webxr:headset'], ['webxr:', 'webxr:headset'], ['webxr:', 'host:', 'webxr:headset']];
const ROLLBACK_CASES = ROLLBACK_PRESSES.flatMap(presses => [false, true].flatMap(switched => (presses.length > 1 ? ['first', 'last'] : ['first']).flatMap(fail =>
  [500, 409, 400].map(status => ({ presses, switched, fail, status, confirmed: fail === 'first' ? 'host:' : presses[0] })))));
test('platform presses and writes together: a failed or refused write leaves the slot on the last confirmed platform', () => {
  const facts = (current: string) => project({ current, options: { display: ['host:', 'webxr:', 'webxr:headset'], build: ['host:', 'webxr:headset'] } });
  for (const c of ROLLBACK_CASES) {
    const s = selection({ [SLOT]: 'desktop', 'panel.surface': 'display' }), w = saves(), writes: any[] = [];
    let saved = 'host:', shown = 'host:', puts = 0, failFrom = c.fail === 'first' ? 1 : 2;
    const toSelection = (event: any, context: any = {}) => { for (const e of s.send(event, context) as any[]) if (e.type === 'save-platform') toSaves({ type: 'save-request', projectId: 'a', choice: e.choice, request: e.request }); };
    const toSaves = (event: any) => { for (const e of w.send(event, { projectExists: true }) as any[]) {
      if (e.type === 'preview-platform') shown = e.choice;
      if (e.type === 'write-platform' || e.type === 'rebase-platform') writes.push(e);
      if (e.type === 'settle') toSelection({ type: 'platform-settled', request: e.request, saved: e.saved, ...(e.error ? { error: e.error } : {}) });
    } };
    const answer = () => {
      const e = writes.shift(), error = new Error(String(c.status));
      if (++puts >= failFrom) toSaves(e.type === 'rebase-platform' ? { type: 'rebase-settled', projectId: 'a', status: c.status, error }
        : { type: 'save-failed', projectId: 'a', status: c.status, error, ...(c.status === 400 ? { fields: [{ field: 'platform', message: 'Refused' }] } : {}) });
      else { saved = e.choice; toSaves({ type: e.type === 'rebase-platform' ? 'rebase-settled' : 'save-written', projectId: 'a' }); }
    };
    const name = `${c.presses.join(' > ')}${c.switched ? ', then Build' : ''}, ${c.fail} write fails with ${c.status}`;
    c.presses.forEach((choice, i) => toSelection({ type: 'platform-press', projectId: 'a', surface: 'display', choice, request: `p${i}` }));
    if (c.switched) toSelection({ type: 'surface-switch', projectId: 'a', surface: 'build', request: 's1' }, { project: facts(shown) });
    while (writes.length) answer();
    assert.deepEqual([s.storage[SLOT], saved], [ROLLBACK_SLOT[c.confirmed], c.confirmed], name);
    if (!c.switched) continue;
    failFrom = Infinity;
    toSelection({ type: 'surface-switch', projectId: 'a', surface: 'display', request: 's2' }, { project: facts(saved) });
    while (writes.length) answer();
    assert.deepEqual([s.storage[SLOT], saved], [ROLLBACK_SLOT[c.confirmed], c.confirmed], `${name}: returning to Run never saves the rejected platform`);
  }
});

test('the pending platform choice lives in the write state, so a projects reload while it saves keeps it (platform-switch)', () => {
  const w = saves();
  w.send({ type: 'save-request', projectId: 'a', choice: 'host:station', request: 'p1' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'webxr:headset', request: 'p2' });
  assert.deepEqual(w.state, { writes: { a: { choice: 'host:station', requests: ['p1'], queued: { choice: 'webxr:headset', requests: ['p2'] }, rebasing: null } } }, 'the newest pending choice is kept');
  w.send({ type: 'save-written', projectId: 'a' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'host:', request: 'p3' });
  w.send({ type: 'save-written', projectId: 'a' });
  w.send({ type: 'save-request', projectId: 'a', choice: 'host:', request: 'p4' });
  w.send({ type: 'save-failed', projectId: 'a', status: 500, error: new Error('Fixture refusal') });
  assert.deepEqual(w.state, { writes: {} }, 'no pending choice lingers after a failed save');
});

test('Run from Build or Publish: the Run tab\'s platform where Browser is not offered, Publish unpinned, idle traffic holds a starting pin (run-keeps-tab)', () => {
  const noBrowser = (current: string) => project({ current, options: { display: ['host:', 'webxr:headset'], build: ['host:', 'host:station', 'webxr:headset'] } });
  const s = selection({ [SLOT]: 'alt', 'panel.surface': 'build' });
  assert.deepEqual(s.send({ type: 'run-press', projectId: 'a', pin: 'pin1', request: 'r1' }, { project: noBrowser('host:station') }), [save('host:', 'r1')]);
  assert.deepEqual(s.state.pins.a, { id: 'pin1', surface: 'build', choice: 'host:station', starting: true, releasing: false }, 'Build keeps Station, the version source');
  assert.deepEqual(s.send({ type: 'release-pins' }, { run: { phase: 'idle', projectId: null as any }, jobs: [{ kind: 'build', projectId: 'a', state: 'running' }], projects: { a: noBrowser('host:') } }), [],
    'a job event and an idle run event mid-save do not release the starting pin');
  const pub = selection({ [SLOT]: 'alt', 'panel.surface': 'publish' });
  assert.equal(runPlatformChoice(noBrowser('host:'), pub.storage, 'publish'), null, 'Publish runs the app\'s Run platform as saved');
  assert.deepEqual(pub.send({ type: 'run-press', projectId: 'a', pin: 'x', request: 'r2' }, { project: noBrowser('host:') }), []);
  assert.equal(projectSurface(noBrowser('host:'), pub.storage, pub.state.pins.a), 'publish', 'Publish stays selected');
});

test('a Run drag saved, then a newer Build drag refused: both surfaces roll back to the Run drag (platform-drag)', () => {
  const o = order(LAYOUT);
  o.send({ type: 'order-drop', slots: ['alt', 'desktop', 'headset'] });
  o.send({ type: 'order-drop', slots: ['headset', 'alt', 'desktop'] });
  o.send({ type: 'order-write-acked', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } });
  assert.deepEqual(o.send({ type: 'order-write-failed', error: { message: 'fixture layout refused' } }), [{ type: 'read-order' }]);
  o.send({ type: 'order-read-settled', saved: { revision: 2, platformSlots: ['alt', 'desktop', 'headset'] } });
  assert.deepEqual(platformOrderFor(o.state.layout, 'display'), ['webxr:', 'host:', 'webxr:headset']);
  assert.deepEqual(platformOrderFor(o.state.layout, 'build'), ['host:station', 'host:', 'webxr:headset']);
  assert.equal(o.state.pending, 0);
});

// platform-slot-rollback's 30 refusal rows above are complemented by success, network failure and a successful
// 409 rebase across both Build and Publish. Neither switch is a newer platform press.
for (const presses of ROLLBACK_PRESSES) for (const surface of [null, 'build', 'publish']) for (const reply of ['success', 'network', '409-rebase']) {
  test(`migration queued platforms: ${presses.join(' > ')} / ${surface ?? 'Run'} / ${reply}`, () => {
    const s = selection({ [SLOT]: 'desktop', 'panel.surface': 'display' }), w = saves();
    const writeEffects: any[] = [];
    const feed = (effects: any[]) => {
      writeEffects.push(...effects);
      for (const e of effects) if (e.type === 'settle') s.send({ type: 'platform-settled', request: e.request, saved: e.saved, ...(e.error ? { error: e.error } : {}) });
    };
    presses.forEach((choice, index) => {
      assert.deepEqual(s.send({ type: 'platform-press', projectId: 'a', surface: 'display', choice, request: `p${index}` }), [set(SLOT, ROLLBACK_SLOT[choice]), save(choice, `p${index}`)]);
      feed(w.send({ type: 'save-request', projectId: 'a', choice, request: `p${index}` }));
    });
    assert.deepEqual(writeEffects, [preview(presses[0]), write(presses[0]), ...presses.slice(1).map(preview)]);
    if (surface) {
      const effects = s.send({ type: 'surface-switch', projectId: 'a', surface, request: 's1' }, { project: project({ current: 'webxr:headset', options: { display: ['host:', 'webxr:', 'webxr:headset'], build: ['host:', 'webxr:headset'] } }) });
      assert.deepEqual(effects, surface === 'publish' ? [set('panel.surface', 'publish'), render, save('host:', 's1')] : [set('panel.surface', 'build'), render]);
      // Publish chooses a playable host without replacing the shared Headset slot.
      if (surface === 'publish') feed(w.send({ type: 'save-request', projectId: 'a', choice: 'host:', request: 's1' }));
    }
    const queued = [...presses.slice(1).map((_, i) => `p${i + 1}`), ...(surface === 'publish' ? ['s1'] : [])];
    const finalChoice = surface === 'publish' ? 'host:' : 'webxr:headset';
    writeEffects.length = 0;
    const failed = new Error('network');
    if (reply === 'network') {
      feed(w.send({ type: 'save-failed', projectId: 'a', error: failed }));
      assert.deepEqual(writeEffects, [...queued.map(request => settle(request, false)), { type: 'restore-project', projectId: 'a' }, settle('p0', false, failed)]);
    } else if (reply === '409-rebase') {
      feed(w.send({ type: 'save-failed', projectId: 'a', status: 409, error: new Error('stale') }));
      assert.deepEqual(writeEffects, [{ type: 'rebase-platform', projectId: 'a', choice: finalChoice }]);
      writeEffects.length = 0;
      feed(w.send({ type: 'rebase-settled', projectId: 'a' }));
      assert.deepEqual(writeEffects, [settle('p0', finalChoice), ...queued.map(request => settle(request, finalChoice)), ...done]);
    } else {
      feed(w.send({ type: 'save-written', projectId: 'a' }));
      if (!queued.length) assert.deepEqual(writeEffects, [settle('p0', 'webxr:headset'), ...done]);
      else {
        assert.deepEqual(writeEffects, [settle('p0', presses.length === 1 ? 'webxr:headset' : 'webxr:'), preview(finalChoice), write(finalChoice)]);
        writeEffects.length = 0;
        feed(w.send({ type: 'save-written', projectId: 'a' }));
        assert.deepEqual(writeEffects, [...queued.map(request => settle(request, finalChoice)), ...done]);
      }
    }
    assert.deepEqual(w.state, { writes: {} });
    assert.deepEqual(s.state.requests, {});
    assert.equal(s.storage[SLOT], reply === 'network' ? 'desktop' : 'headset');
    assert.equal(s.storage['panel.surface'], surface ?? 'display');
    assert.deepEqual(s.send({ type: 'platform-settled', request: 'p0', saved: false }), [], 'stale completion cannot undo a settled newer choice');
  });
}
