import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeliveredAppInputBroker, DELIVERED_INPUT_LIMITS, DELIVERED_CONTROL_DEADLINE_MS, type DeliveredEvent, type DeliveredTimers } from '../src/delivered-app-input.ts';
import type { connectRawObserver } from '../src/raw-hand-socket.ts';

// Synthetic authenticated-native peer only. This is NOT a native delivery or applied-Pause fixture.
function fixture(options: { clock?: boolean; kinds?: string[]; timers?: DeliveredTimers; now?: () => number } = {}) {
  let callbacks: Parameters<typeof connectRawObserver>[2]; let wire = 0, closed = 0, generation = 0;
  const connect: typeof connectRawObserver = (_url, _boot, cb) => { callbacks = cb; return { close() { closed++; } }; };
  const broker = new DeliveredAppInputBroker(options.now ?? (() => 1000), connect, options.timers), owner = new AbortController();
  const producer = broker.createProducer({ targetId: 'app', runEpoch: 'run', surfaceId: 'surface', url: 'https://app.local/index.html', enabledKinds: options.kinds ?? ['mouse', 'keyboard'], origin: 'http://127.0.0.1:5180' });
  const api = broker.capability({ signal: owner.signal });
  producer.attach({ version: 1, url: 'ws://127.0.0.1:1/hands' });
  const send = (value: object) => {
    const text = Buffer.from(JSON.stringify(value)), bytes = Buffer.alloc(80 + text.length); bytes[0] = 25; bytes[1] = 1; bytes.writeUInt32LE(++wire, 4); Buffer.from(producer.bootstrap.epoch).copy(bytes, 16); text.copy(bytes, 80); callbacks.packet(bytes);
  };
  const register = (documentEpoch = 'doc') => send({ kind: 'register', documentEpoch, documentGeneration: ++generation, focused: true, sourceEpoch: 'source-' + documentEpoch, runEpoch: 'run', surfaceId: 'surface', url: 'https://app.local/index.html', clock: { offsetMs: 5000, uncertaintyMs: 0 }, control: { paused: false, revision: 0, commandId: null } });
  const ready = () => send({ kind: 'ready', documentEpoch: 'doc', commandId: 0, revision: 0, paused: false, frontierMs: 5000, appliedMs: 5000, throughSequence: 0 });
  register(); if (options.clock !== false) callbacks.clock(1000, 5000, 5000, 1000);
  const open = () => api.observe(api.sources().sources[0]);
  const event = (sequence: number, data: object = { type: 'focus', focused: true }, inputKind = 'keyboard', sourceSequence = sequence, extra = {}) => send({ kind: 'publication', documentEpoch: 'doc', sequence, sourceSequence, inputKind, observedMs: 5001, sourceTimeMs: 1, uncertaintyMs: 0, data, ...extra });
  const applied = (sequence: number, revision: number, paused: boolean, sourceSequences = { mouse: 0, keyboard: 0 }, extra = {}) => send({ kind: 'control', phase: 'applied', documentEpoch: 'doc', sourceEpoch: 'source-doc', sequence, commandId: 'c' + revision, revision, paused, sourceSequences, sourceTimeMs: 1, observedMs: 5001, ...extra });
  return { broker, producer, owner, api, open, send, event, ready, register, applied, get callbacks() { return callbacks; }, get closed() { return closed; }, close() { broker.close(); } };
}
const text = (transactionId: number, phase = 'commit', value = 'fixture text') => ({ type: 'text', transactionId, transactionSequence: transactionId, phase, route: 'native-default', text: value, inputType: 'insertText', isComposing: false });
const mouse = () => ({ type: 'move', pointerId: 1, button: -1, buttons: 0, modifiers: 0, mode: 'absolute', x: .25, y: .5, viewport: { width: 640, height: 480, scale: 1, generation: 0 } });

test('discovery is passive and exposes neither registration nor source-control authority', () => {
  const broker = new DeliveredAppInputBroker(), owner = new AbortController(), api = broker.capability({ signal: owner.signal });
  try { assert.deepEqual(api.sources(), { revision: 0, sources: [] }); assert.equal('createProducer' in api, false); assert.equal('register' in api, false); assert.equal('send' in api, false); assert.equal(api.version, 1); assert.equal(Object.isFrozen(api.limits), true); }
  finally { broker.close(); }
});
test('registered idle observation requires mapping; control is only the registration\'s genuine initial applied state', () => {
  for (const options of [{ clock: false }, {}]) {
    const f = fixture(options); try { const s = f.api.sources().sources[0]; assert.equal(s.available, !Object.values(options).includes(false)); assert.equal(s.captureReady, s.available); assert.deepEqual(s.control, { supported: true, paused: false, known: true, revision: 0, commandId: null, appliedSequence: null }); if (s.available) { const h = f.open(); assert.equal(h.startAfterSequence, 0); h.close(); } else assert.throws(f.open); } finally { f.close(); }
  }
});
test('subscriptions have immutable owned snapshots and owner abort releases them', () => {
  const f = fixture(); let reads = 0;
  try { f.api.subscribeSources(value => { reads++; assert.ok(Object.isFrozen(value)); assert.ok(Object.isFrozen(value.sources[0])); }); f.owner.abort(); const previous = reads; f.ready(); assert.equal(reads, previous); assert.throws(() => f.api.sources(), /owner-retired/); }
  finally { f.close(); }
});
test('one pending read, original sequences and equal-time mouse/key total order', async () => {
  const f = fixture(), h = f.open();
  try {
    const first = h.read(); await assert.rejects(h.read(), /One observation/);
    f.event(1, mouse(), 'mouse', 1); const m = await first;
    f.event(2, text(1), 'keyboard', 1); const k = await h.read();
    assert.equal(m?.kind, 'publication'); assert.equal(k?.kind, 'publication');
    if (m?.kind === 'publication' && k?.kind === 'publication') { assert.equal(m.sourceSequence, 1); assert.equal(k.sourceSequence, 1); assert.equal(m.sourceTimeMs, k.sourceTimeMs); assert.deepEqual([m.sequence, k.sequence], [1, 2]); assert.equal(k.observedMs, 5001); assert.equal(k.arrivalMs, 1000); assert.equal(Object.isFrozen(k.data), true); }
  } finally { f.close(); }
});
test('subscribers do not receive pre-observation history', async () => {
  const f = fixture(); try { f.event(1); const h = f.open(); assert.equal(h.startAfterSequence, 1); f.event(2); assert.equal((await h.read())?.kind, 'publication'); h.close(); } finally { f.close(); }
});
test('slow subscriber overflow has a reserved terminal, without affecting a reader keeping up', async () => {
  const f = fixture(), slow = f.open(), fast = f.open();
  try {
    for (let sequence = 1; sequence <= DELIVERED_INPUT_LIMITS.records + 1; sequence++) { f.event(sequence); assert.equal((await fast.read())?.kind, 'publication'); }
    const terminal = await slow.read(); assert.equal(terminal?.kind, 'terminal');
    if (terminal?.kind === 'terminal') { assert.equal(terminal.reason, 'subscriber-overflow'); assert.equal(terminal.lastAcceptedSequence, 0); assert.equal(terminal.firstMissingSequence, 1); }
    assert.equal(await slow.read(), null); assert.equal(f.api.sources().sources[0].available, true);
  } finally { f.close(); }
});
test('document replacement retires handles and grants no old identity access', async () => {
  const f = fixture(), old = f.api.sources().sources[0], h = f.open();
  try { const pending = h.read(); f.register('replacement'); assert.equal((await pending)?.kind, 'terminal'); assert.throws(() => f.api.observe(old)); assert.notEqual(f.api.sources().sources[0].sourceId, old.sourceId); assert.equal(f.api.sources().sources[0].available, true); assert.equal(f.api.sources().sources[0].captureReady, true); }
  finally { f.close(); }
});
test('document retirement does not transfer a handle or terminate the host transport', async () => {
  const f = fixture(), h = f.open(); try { f.send({ kind: 'terminal', documentEpoch: 'doc', reason: 'document-retired' }); assert.equal((await h.read())?.kind, 'terminal'); assert.equal(f.api.sources().sources.length, 0); f.register('next'); assert.equal(f.api.sources().sources[0].documentEpoch, 'next'); assert.equal(f.closed, 0); } finally { f.close(); }
});
test('owner abort wakes reads, releases capacity and prevents reuse', async () => {
  const f = fixture(), h = f.open(); try { const pending = h.read(); f.owner.abort(); const e = await pending; assert.equal(e?.kind, 'terminal'); assert.equal(await h.read(), null); assert.throws(f.open); } finally { f.close(); }
});
test('observation handle capacity is finite and closing returns credit', () => {
  const f = fixture(), handles = Array.from({ length: 8 }, f.open);
  try { assert.throws(f.open); handles[0].close(); const h = f.open(); h.close(); } finally { f.close(); }
});
const invalid: [string, (f: ReturnType<typeof fixture>) => void][] = [
  ['source sequence gap', f => f.event(1, { type: 'focus', focused: true }, 'keyboard', 2)],
  ['global sequence gap', f => f.event(2)],
  ['disabled input kind', f => f.event(1, mouse(), 'controller')],
  ['wrong document', f => f.event(1, undefined, 'keyboard', 1, { documentEpoch: 'old' })],
  ['unknown input fields', f => f.event(1, { type: 'focus', focused: true, extra: true })],
  ['invalid key repeat', f => f.event(1, { type: 'up', code: 'KeyA', key: 'a', location: 0, modifiers: 0, repeat: true, transactionId: 1 })],
  ['oversized text', f => f.event(1, text(1, 'commit', 'x'.repeat(65537)))],
  ['invalid mouse number', f => f.event(1, { ...mouse(), x: null }, 'mouse')],
  ['invalid wheel unit', f => f.event(1, { ...mouse(), type: 'wheel', wheel: { x: 0, y: 1, z: 0, unit: 'guess' } }, 'mouse')],
  ['unsupported pointer mode', f => f.event(1, { ...mouse(), mode: 'relative' }, 'mouse')],
  ['invalid original clock', f => f.event(1, undefined, 'keyboard', 1, { sourceTimeMs: 10000 })],
  ['wrong initial applied receipt', f => f.send({ kind: 'ready', documentEpoch: 'doc', commandId: 1, revision: 0, paused: false, frontierMs: 0, appliedMs: 0, throughSequence: 0 })],
];
for (const [name, send] of invalid) test(name + ' terminates honestly without returning payload in the reason', async () => {
  const f = fixture(), h = f.open(); try { const pending = h.read(); send(f); const e = await pending; assert.equal(e?.kind, 'terminal'); if (e?.kind === 'terminal') assert.equal(e.reason, 'invalid-input'); assert.equal(f.api.sources().sources.length, 0); assert.equal(f.closed, 1); } finally { f.close(); }
});
test('physical key and resulting text retain distinct roles, route and all supplied text', async () => {
  const f = fixture(), h = f.open();
  try { f.event(1, { type: 'down', code: 'KeyA', key: 'a', location: 0, modifiers: 0, repeat: false, transactionId: 1 }); f.event(2, text(1, 'intent', 'α🙂')); f.event(3, text(1, 'commit', 'α🙂')); const events: DeliveredEvent[] = []; for (let i = 0; i < 3; i++) events.push((await h.read())!); assert.deepEqual(events.map(e => e.kind === 'publication' ? e.data.type : e.kind), ['down', 'text', 'text']); assert.equal(events[2].kind === 'publication' && events[2].data.text, 'α🙂'); }
  finally { f.close(); }
});
test('conflicting or duplicate closed text transaction fails instead of a second commit', async () => {
  for (const conflict of [false, true]) {
    const f = fixture(), h = f.open(); try { f.event(1, text(1, conflict ? 'intent' : 'commit')); await h.read(); f.event(2, { ...text(1), ...(conflict ? { route: 'committed-edit' } : {}) }); assert.equal((await h.read())?.kind, 'terminal'); } finally { f.close(); }
  }
});
test('an older open composition may only close after the next starts, once', async () => {
  const composing = (id: number, value: string) => ({ ...text(id, 'composition', value), inputType: 'compositionupdate', isComposing: true });
  const f = fixture(), h = f.open();
  try {
    f.event(1, composing(1, 'held')); f.event(2, composing(2, 'b')); f.event(3, text(1, 'commit', 'held')); f.event(4, text(2, 'commit', 'b'));
    const events: DeliveredEvent[] = []; for (let i = 0; i < 4; i++) events.push((await h.read())!);
    assert.deepEqual(events.map(e => e.kind === 'publication' && [e.data.transactionId, e.data.phase]), [[1, 'composition'], [2, 'composition'], [1, 'commit'], [2, 'commit']]);
    f.event(5, text(1, 'commit', 'held')); assert.equal((await h.read())?.kind, 'terminal');
  } finally { f.close(); }
  const g = fixture(), k = g.open();
  try { g.event(1, composing(1, 'a')); g.event(2, composing(2, 'b')); await k.read(); await k.read(); g.event(3, composing(1, 'c')); assert.equal((await k.read())?.kind, 'terminal'); } finally { g.close(); }
});
test('an in-band applied control record is a half-open frontier with exact per-kind watermarks', async () => {
  const f = fixture(), h = f.open();
  try {
    f.event(1, text(1)); f.event(2, mouse(), 'mouse', 1); f.producer.command(true, 'c1'); f.applied(3, 1, true, { mouse: 1, keyboard: 1 }); f.event(4, text(2), 'keyboard', 2);
    f.send({ kind: 'control', phase: 'refused', documentEpoch: 'doc', commandId: 'late', revision: 9, reason: 'revision' });
    const events: DeliveredEvent[] = []; for (let i = 0; i < 5; i++) events.push((await h.read())!);
    assert.deepEqual(events.map(e => e.kind), ['publication', 'publication', 'control', 'control', 'publication']);
    const edge = events[3]; assert.ok(edge.kind === 'control' && edge.phase === 'applied' && edge.paused && edge.revision === 1 && edge.sequence === 3);
    // Half-open: lower sequences precede the edge, higher follow it; the record itself carries no input.
    assert.ok(events.every(e => e.kind !== 'publication' || e.sequence !== 3)); assert.equal(f.api.sources().sources[0].lastSequence, 4);
  } finally { f.close(); }
  for (const [name, bad] of [['wrong watermark', (f: ReturnType<typeof fixture>) => f.applied(2, 1, true, { mouse: 0, keyboard: 0 })], ['revision gap', (f: ReturnType<typeof fixture>) => f.applied(2, 2, true, { mouse: 0, keyboard: 1 })], ['sequence gap', (f: ReturnType<typeof fixture>) => f.applied(3, 1, true, { mouse: 0, keyboard: 1 })], ['other source', (f: ReturnType<typeof fixture>) => f.applied(2, 1, true, { mouse: 0, keyboard: 1 }, { sourceEpoch: 'other' })]] as const) {
    const f = fixture(), h = f.open();
    try { f.event(1, text(1)); await h.read(); f.producer.command(true, 'c1'); await h.read(); bad(f); assert.equal((await h.read())?.kind, 'terminal', name); } finally { f.close(); }
  }
});
test('clock discontinuity retires observation independently of input traffic', async () => {
  const f = fixture(), h = f.open(); try { const pending = h.read(); f.callbacks.clock(1000, 6000, 6000, 1000); assert.equal((await pending)?.kind, 'terminal'); assert.equal(f.api.sources().sources.length, 0); } finally { f.close(); }
});
test('maximum text and byte pressure remain bounded without truncation', async () => {
  const f = fixture(), h = f.open(); try { for (let i = 1; i < 100; i++) f.event(i, text(i, 'commit', 'x'.repeat(65536))); assert.ok(f.producer.records.length < 64); const e = await h.read(); assert.equal(e?.kind, 'terminal'); const current = f.open(); f.event(100, text(100, 'commit', 'x'.repeat(65536))); const event = await current.read(); assert.equal(event?.kind === 'publication' && (event.data.text as string).length, 65536); } finally { f.close(); }
});
test('accepted focus boundary updates the published descriptor for late observers', async () => {
  const f = fixture(), h = f.open();
  try {
    assert.equal(f.api.sources().sources[0].focused, true);
    f.event(1, { type: 'focus', focused: false }); assert.equal((await h.read())?.kind, 'publication');
    const late = f.api.sources().sources[0]; assert.equal(late.focused, false); assert.equal(late.lastSequence, 1);
    f.event(2, { type: 'focus', focused: true }); assert.equal(f.api.sources().sources[0].focused, true);
  } finally { f.close(); }
});
test('every accepted publication advances the revision and notifies source subscribers coherently', () => {
  const f = fixture();
  try {
    const received: { revision: number; sources: { lastSequence: number; focused: boolean }[] }[] = []; f.api.subscribeSources(s => received.push(s));
    const before = f.api.sources(); f.event(1, { type: 'focus', focused: false });
    const after = f.api.sources(); assert.ok(after.revision > before.revision); assert.equal(received.at(-1)!.revision, after.revision);
    assert.deepEqual([received.at(-1)!.sources[0].lastSequence, received.at(-1)!.sources[0].focused], [1, false]);
    f.event(2, { type: 'down', code: 'KeyA', key: 'a', location: 0, repeat: false, modifiers: 0, transactionId: 1 });
    assert.ok(f.api.sources().revision > after.revision); assert.equal(received.at(-1)!.sources[0].lastSequence, 2);
  } finally { f.close(); }
});

// Injected monotonic clock and timers: deadlines fire only when the test advances time.
function clock() {
  let now = 1000; const pending = new Map<number, { at: number; run: () => void }>(); let next = 0;
  const timers: DeliveredTimers = { set: (run, ms) => { pending.set(++next, { at: now + ms, run }); return next; }, clear: id => { pending.delete(id as number); } };
  return { timers, now: () => now, advance(ms: number) { now += ms; for (const [id, t] of [...pending]) if (t.at <= now) { pending.delete(id); t.run(); } }, get pending() { return pending.size; } };
}
const key = (type: 'down' | 'up') => ({ type, code: 'KeyA', key: 'a', location: 0, repeat: false, modifiers: 0, transactionId: null });
test('intent publishes uncertainty on both edges and only the in-band applied record makes the state known', async () => {
  const c = clock(), f = fixture({ timers: c.timers, now: c.now }), h = f.open();
  try {
    assert.deepEqual(f.api.sources().sources[0].control, { supported: true, paused: false, known: true, revision: 0, commandId: null, appliedSequence: null });
    f.event(1, key('down'));
    const command = f.producer.command(true, 'c1');
    assert.deepEqual(command, { version: 1, runEpoch: 'run', documentEpoch: 'doc', sourceEpoch: 'source-doc', commandId: 'c1', revision: 1, baseRevision: 0, paused: true });
    assert.deepEqual(f.api.sources().sources[0].captureBoundary, { phase: 'intent', atMs: 1000, afterSequence: 1 });
    const uncertain = f.api.sources().sources[0].control; assert.ok(uncertain.supported && uncertain.known === false && uncertain.paused === true && uncertain.revision === 0);
    // Held 1.5 s: input keeps flowing inside the uncertain interval; nothing is authoritative yet.
    c.advance(1500); f.event(2, key('up'), 'keyboard', 2);
    f.producer.receipt({ kind: 'control', runEpoch: 'run', phase: 'applied', commandId: 'c1', revision: 1, paused: true, documentEpoch: 'doc', sequence: 3 });
    assert.equal(f.api.sources().sources[0].control.supported && f.api.sources().sources[0].control.known, false, 'A host echo is not the frontier');
    f.applied(3, 1, true, { mouse: 0, keyboard: 2 });
    const events: DeliveredEvent[] = []; for (let i = 0; i < 4; i++) events.push((await h.read())!);
    assert.deepEqual(events.map(e => e.kind === 'control' ? e.phase : e.kind), ['publication', 'intent', 'publication', 'applied']);
    const intent = events[1]; assert.ok(intent.kind === 'control' && intent.phase === 'intent' && intent.afterSequence === 1 && intent.paused && intent.revision === 1);
    // Exactly once: the uncertain publication is delivered as it was, not re-labelled after confirmation (no backfill).
    assert.equal((events[2] as any).sequence, 2); assert.equal(Object.hasOwn(events[2], 'paused'), false);
    assert.deepEqual(f.api.sources().sources[0].control, { supported: true, paused: true, known: true, revision: 1, commandId: 'c1', appliedSequence: 3 });
    assert.deepEqual(f.api.sources().sources[0].captureBoundary, { phase: 'applied', atMs: 1001, afterSequence: 3 }, 'boundary uses original dispatch mapping, not the receipt at 2500');
    f.producer.command(false, 'c2'); f.applied(4, 2, false, { mouse: 0, keyboard: 2 });
    const resume: DeliveredEvent[] = [await h.read() as DeliveredEvent, await h.read() as DeliveredEvent];
    assert.deepEqual(resume.map(e => e.kind === 'control' && e.phase), ['intent', 'applied']);
    assert.equal(c.pending, 0, 'Confirmed edges leave no deadline'); assert.equal(f.api.sources().sources[0].available, true);
  } finally { f.close(); }
});
test('an edge unconfirmed for five monotonic seconds retires the source with control-unconfirmed', async () => {
  const c = clock(), f = fixture({ timers: c.timers, now: c.now }), h = f.open();
  try {
    f.producer.command(true, 'c1'); await h.read(); c.advance(DELIVERED_CONTROL_DEADLINE_MS - 1); assert.equal(f.api.sources().sources.length, 1);
    c.advance(1); const end = await h.read(); assert.equal(end?.kind, 'terminal'); assert.equal(end?.kind === 'terminal' && end.reason, 'control-unconfirmed');
    assert.equal(f.api.sources().sources.length, 0); assert.throws(() => f.producer.command(false, 'c2'), /no-control-source/);
    f.applied(1, 1, true); assert.equal(f.api.sources().sources.length, 0, 'A late record cannot revive retired authority');
  } finally { f.close(); }
});
test('a newer command is refused while uncertain; stale and duplicate receipts change nothing; a refusal ends the intent', async () => {
  const c = clock(), f = fixture({ timers: c.timers, now: c.now }), h = f.open();
  try {
    f.producer.command(true, 'c1'); assert.throws(() => f.producer.command(false, 'c2'), /control-uncertain/);
    for (const stale of [{ commandId: 'other', revision: 1 }, { commandId: 'c1', revision: 7 }, { commandId: 'c1', revision: 1, documentEpoch: 'old' }, { commandId: 'c1', revision: 1, runEpoch: 'other-run' }])
      f.producer.receipt({ kind: 'control', runEpoch: 'run', phase: 'refused', reason: 'revision', ...stale });
    assert.equal(f.producer.staleReceipts, 4); assert.equal(f.producer.uncertain, true);
    f.producer.receipt({ kind: 'control', runEpoch: 'run', phase: 'refused', commandId: 'c1', revision: 1, reason: 'revision', documentEpoch: 'doc' });
    assert.equal(f.producer.uncertain, false); assert.deepEqual(f.api.sources().sources[0].control, { supported: true, paused: false, known: true, revision: 0, commandId: null, appliedSequence: null });
    const events = [await h.read(), await h.read()]; assert.deepEqual(events.map(e => e?.kind === 'control' && e.phase), ['intent', 'refused']);
    f.producer.command(true, 'c3'); f.applied(1, 1, true, { mouse: 0, keyboard: 0 }, { commandId: 'c3' }); await h.read(); await h.read();
    const cached = { kind: 'control' as const, runEpoch: 'run', phase: 'applied' as const, commandId: 'c3', revision: 1, paused: true, documentEpoch: 'doc', sequence: 1 };
    f.producer.receipt(cached); f.producer.receipt(cached); assert.equal(f.producer.staleReceipts, 6);
    assert.deepEqual(f.api.sources().sources[0].control, { supported: true, paused: true, known: true, revision: 1, commandId: 'c3', appliedSequence: 1 });
    c.advance(10000); assert.equal(f.api.sources().sources[0].available, true);
  } finally { f.close(); }
  for (const bad of [{ commandId: 'unsent' }, { paused: false }]) {
    const g = fixture(), k = g.open();
    try { g.producer.command(true, 'c1'); await k.read(); g.applied(1, 1, (bad as any).paused ?? true, { mouse: 0, keyboard: 0 }, { commandId: (bad as any).commandId ?? 'c1' }); assert.equal((await k.read())?.kind, 'terminal'); } finally { g.close(); }
  }
});
test('document replacement retires an uncertain edge with the old handles; the new registration brings its own applied state', async () => {
  const c = clock(), f = fixture({ timers: c.timers, now: c.now }), h = f.open();
  try {
    f.producer.command(true, 'c1'); await h.read();
    f.send({ kind: 'register', documentEpoch: 'doc2', documentGeneration: 2, focused: true, sourceEpoch: 'source-doc2', runEpoch: 'run', surfaceId: 'surface', url: 'https://app.local/index.html', clock: { offsetMs: 5000, uncertaintyMs: 0 }, control: { paused: false, revision: 0, commandId: null } });
    assert.equal((await h.read())?.kind, 'terminal'); assert.equal(f.producer.uncertain, false); assert.equal(c.pending, 0);
    const next = f.api.sources().sources[0]; assert.equal(next.documentEpoch, 'doc2'); assert.deepEqual(next.control, { supported: true, paused: false, known: true, revision: 0, commandId: null, appliedSequence: null });
    f.producer.receipt({ kind: 'control', runEpoch: 'run', phase: 'refused', commandId: 'c1', revision: 1, reason: 'document-replaced', documentEpoch: 'doc' }); assert.equal(f.producer.staleReceipts, 1);
    c.advance(10000); assert.equal(f.api.sources().sources[0]?.available, true);
  } finally { f.close(); }
});

test('captureReady truth table: mapping, genuine applied state, supported kinds, no pending control, not retired', async () => {
  const c = clock();
  const ready = (f: ReturnType<typeof fixture>) => f.api.sources().sources[0]?.captureReady ?? false;
  const unmapped = fixture({ clock: false }); try { assert.equal(ready(unmapped), false, 'no clock mapping'); } finally { unmapped.close(); }
  const hands = fixture({ kinds: ['mouse', 'hands'] }); try { assert.equal(hands.api.sources().sources[0].available, true); assert.equal(ready(hands), true, 'digital readiness is independent of the separately provided Hands source'); assert.deepEqual(hands.api.sources().sources[0].supportedKinds, ['mouse']); } finally { hands.close(); }
  const f = fixture({ timers: c.timers, now: c.now });
  try {
    assert.equal(ready(f), true, 'registered, mapped, genuine initial state, mouse/keyboard only');
    f.producer.command(true, 'c1'); assert.equal(ready(f), false, 'pending control');
    f.applied(1, 1, true); assert.equal(ready(f), true, 'a newer applied record restores verified state');
    f.producer.command(false, 'c2'); c.advance(DELIVERED_CONTROL_DEADLINE_MS);
    assert.equal(f.producer.descriptor!.captureReady, false, 'retired after an unconfirmed edge'); assert.equal(f.api.sources().sources.length, 0);
  } finally { f.close(); }
});
test('registration refuses an impossible initial control state: revision 0 is never paused and names no command', async () => {
  for (const control of [{ paused: true, revision: 0, commandId: 'x' }, { paused: true, revision: 0, commandId: null }, { paused: false, revision: 0, commandId: 'x' }, { paused: false, revision: 2, commandId: null }]) {
    const f = fixture();
    try {
      f.send({ kind: 'register', documentEpoch: 'doc2', documentGeneration: 2, focused: true, sourceEpoch: 'source-doc2', runEpoch: 'run', surfaceId: 'surface', url: 'https://app.local/index.html', clock: { offsetMs: 5000, uncertaintyMs: 0 }, control });
      assert.equal(f.api.sources().sources.length, 0, JSON.stringify(control)); assert.equal(f.producer.descriptor?.reason, 'invalid-input');
    } finally { f.close(); }
  }
});
