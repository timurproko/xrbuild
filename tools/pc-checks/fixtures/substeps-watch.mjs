// A stand-in panel's CheckIO calls, checked against each step's substep list (substeps.mjs) as a run goes through them.
// `watchSubsteps(check, options, io)` passes every call on to `io` and keeps them in order; `verify()` then fails when a
// question falls outside its step's list, the position moves back without a relaunch, passes over an entry the list does
// not mark as one to skip, changes the list's length, or a step ends before its last entry that cannot be skipped.
// It resolves to each step's id, list length and last position, for the test to compare with the counts it expects, and
// `positions(part)` then gives every position that step showed, in order.
// `direct()` gives a test that calls a check's runner itself the begin, step and ask calls a Debug run would carry.
import assert from 'node:assert/strict';
import { partsFor } from '../parts.mjs';
import { followSubsteps, matches, substepsFor } from '../substeps.mjs';

export function watchSubsteps(check, options, io) {
  const events = [], shown = new Map();
  const watched = { ...io,
    substeps: state => events.push({ kind: 'state', state }),
    part: id => { events.push({ kind: 'part', id }); io.part?.(id); },
    instruction: (text, preparation) => { events.push({ kind: 'say', text }); io.instruction?.(text, preparation); },
    ...(io.answer ? { answer: async (question, choices, signal) => { events.push({ kind: 'ask', text: question }); return io.answer(question, choices, signal); } } : {}),
    ...(io.recover ? { recover: async reason => { const again = await io.recover(reason); if (again) events.push({ kind: 'relaunch' }); return again; } } : {}),
  };
  const verify = () => {
    const steps = [], parts = partsFor(check).map(part => part.id);
    let step = null, base = 0;
    // Quest connection's one row counts every step's substeps, so a step's positions start after the steps before it.
    const whole = check === 'connection';
    const end = () => {
      if (!step) return;
      const required = step.list.findLastIndex(entry => !entry.skip);
      assert.ok(step.current >= required, `${check} ${step.part}: the step ended at substep ${step.current + 1} of ${step.list.length}, before ${required + 1}`);
      steps.push({ part: step.part, count: step.list.length, reached: step.current + 1 });
    };
    // A state comes before the part, question or instruction that moved it.
    let pending = null;
    for (const event of events) {
      if (event.kind === 'state') { pending = event.state; continue; }
      if (event.kind === 'part' && parts.includes(event.id) && event.id !== step?.part) {
        const previous = step;
        end();
        if (whole && previous) base += previous.list.length;
        step = { part: event.id, list: substepsFor(check, event.id, options), current: -1, relaunched: false };
        shown.set(event.id, []);
        if (pending && !whole) assert.equal(pending.count, step.list.length, `${check} ${event.id}: the list's length`);
      } else if (event.kind === 'relaunch' && step) step.relaunched = true;
      else if (step && pending && pending.current - base !== step.current) {
        pending = { ...pending, current: pending.current - base, count: whole ? step.list.length : pending.count };
        const { list } = step;
        // A list that starts with entries asked only sometimes keeps those it reached first, and is fixed from then on.
        if (pending.count < list.length && step.current < 0) step.list = list.slice(list.length - pending.count);
        assert.equal(pending.count, step.list.length, `${check} ${step.part}: the list never changes its length once shown`);
        assert.ok(pending.current > step.current || step.relaunched, `${check} ${step.part}: moved back from ${step.current + 1} to ${pending.current + 1} without a relaunch`);
        for (let k = step.current + 1; k < pending.current; k++) assert.ok(step.list[k].skip, `${check} ${step.part}: passed over substep ${k + 1} (${step.list[k].start}), which the list does not mark to skip`);
        assert.ok(matches(step.list[pending.current], event.text), `${check} ${step.part}: substep ${pending.current + 1} is not "${event.text}"`);
        step.current = pending.current; step.relaunched = false;
        shown.get(step.part).push(step.current);
      }
      if (event.kind === 'ask' && step) assert.ok(step.current >= 0 && matches(step.list[step.current], event.text), `${check} ${step.part}: the question "${event.text}" is not in its step's list`);
      pending = null;
    }
    end();
    return steps;
  };
  const direct = () => {
    const followed = followSubsteps({ check, ...options }, watched);
    return { begin: id => followed.part(id), say: text => followed.instruction(text), ask: (question, choices) => followed.answer(question, choices) };
  };
  return { io: watched, verify, direct, positions: part => shown.get(part) };
}
