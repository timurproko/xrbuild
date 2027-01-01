// The substeps of each Debug test's step: the questions it asks and the instructions it gives the person to act on, in
// order. The Debug dialog draws one dot for each. Launch waits and status lines are not substeps.
// Each list is built from the tables the step's runner loops over and matches the text the runner gives. An entry with
// `skip` may be passed over by the run (Next, a lane this Quest cannot run, an answer that ends the step); one with
// `lead` exists only when the step asks it first, so the list is fixed at the first substep reached.
import { LIVE_STEPS } from './live.mjs';
import { MODE_PARTS } from './mode-matrix.mjs';
import { APPEARANCE, stylesOf } from './observations.mjs';
import { partsFor, selectedParts, stepsOf } from './parts.mjs';
import { familyOf } from './splits.mjs';
import { INPUT_VARIANTS } from './summaries.mjs';

const say = (start, flags = {}) => ({ start, ...flags });
const skippable = start => say(start, { skip: true });
const LINKS = { cable: 'Cable', wifi: 'Wi-Fi' };
const STYLES = { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' };
const BROWSER_OPEN = 'Is the newly opened app visible and drawing?';

const switchTo = mode => skippable(`switching live to ${mode}`);
// The camera recording of record, turn and tune: the recording's start, then its cue for each third (recordingCue), which a
// recorder that ends early never reaches.
const RECORDING = [say('recording the cameras for '), ...['Hold your hand still', 'Now move your hand slowly.', 'Now move your hand fast'].map(skippable)];

const LISTS = {
  inputs(part) {
    const variant = INPUT_VARIANTS[partsFor('inputs').findIndex(p => p.id === part)], start = say(`${variant.name}: starting`);
    if (variant.controllers && !variant.hands) return [start, ...stylesOf(variant).flatMap(style => [say(`${STYLES[style]}: point at a button.`), say(`${STYLES[style]}: is the dot sharp?`)])];
    if (variant.controllers) return [start, say('Put both controllers down and raise your hands.'), say('Pick up one controller and touch a button with your other hand.')];
    return [start, say('Raise your hands, then press a controller trigger.')];
  },
  // A hand mesh preset asks for the Meta hands, the wrist edge and the fingers; a skeleton preset starts at its own fingers
  // question, so its list drops the two it never asks. Without the Meta hands, the comparisons are passed over.
  handlook: () => [say(APPEARANCE.metaHands, { lead: true }), say(APPEARANCE.wrist, { lead: true, skip: true }),
    say(/^(Bend your fingers:|You should see skeleton hands:)/, { skip: true }),
    ...['left', 'right'].map(side => say(APPEARANCE.touch(side)))],
  mode: () => [say(`${MODE_PARTS[0].name}: starting`), skippable('Put on the headset. Can you see the room?'),
    switchTo('VR'), switchTo('MR'), skippable('Did VR show the app background')],
  eyes: part => [say(`${LINKS[part]}: starting`), switchTo('VR'), switchTo('MR'), switchTo('VR'), switchTo('MR')],
  'webxr-hands'(part) {
    if (part === 'browser') return [say('Browser: opening the app'), say(BROWSER_OPEN), skippable('Browser: recording Hands')];
    const link = LINKS[part];
    return [say(`${link}: starting`), skippable(`${link} MR: recording Hands`), switchTo('VR'), skippable(`${link} VR: recording Hands`), switchTo('MR')];
  },
  wake: () => [say('Take the headset off and let it fall asleep.'), skippable('Is the headset off your head with its screen dark?'), say('The panel confirmed a draw.'),
    skippable('Put the headset on. Does the app still draw?')],
  headset: part => part === 'wifi' ? [say('Unplug the USB cable from the Quest')] : [],
  launch: (part, { platform }) => platform === 'browser' ? [say(BROWSER_OPEN)] : [],
  'headset-package': part => ({ library: [say('First launch: can you see the room')], offline: [say('Offline launch: can you see the room')] })[part] ?? [],
  // One row for the whole test: each step's list follows the one before it (see substepTracker).
  connection: part => ({
    cable: [say('Cable: reading the Quest awake'), say('Cable: waiting for sleep'), say('Cable: waking the Quest'), say('Cable: Play with the cable in'), say('Put on the headset')],
    recovery: [say('Recovery: Cable'), say('Recovery: WiFi Play with the cable in'), skippable('Recovery: pressing the Disconnected')],
    wifi: [say('Unplug the USB cable from the Quest'), say('Wi-Fi: waiting for sleep'), say('Wi-Fi: app open, nobody wearing it'), say('Put on the headset'), say('Wi-Fi: plug the USB cable back into the Quest')],
  })[part],
  'pointer-input': part => [say(`${stepsOf('pointer-input').find(p => p.id === part).name}: starting`), ...LIVE_STEPS[part].map(step => say(step.question))],
  record: part => part === 'capture' ? RECORDING : [],
  turn: part => part === 'capture' ? RECORDING : [],
  tune: part => part === 'capture' ? RECORDING : [],
  eyewidth: part => part === 'visual' ? [say('Do thin edges, small text and your hand look the same')] : [],
};

/** The substeps of one step of a check, for the run's options (the platform decides App launch's). */
export function substepsFor(check, part, options = {}) {
  return LISTS[familyOf(check)]?.(part, options) ?? [];
}

/** Whether a question or instruction is this substep. */
export const matches = (entry, text) => typeof entry.start === 'string' ? text.startsWith(entry.start) : entry.start.test(text);

/**
 * Follows one run's steps through their substep lists. The window draws one row of dots for the whole test, one dot for
 * each substep and one for a step with none, so `report` gets `{ count, current, step }` before the text that moved it
 * reaches the panel: `count` is the row's length, `current` the dot in progress (the step's first dot until a substep is
 * reached), and `step` the current step's own dots as `{ from, count }`, which the window shows alone when the row does
 * not fit.
 */
function substepTracker(check, options, report) {
  let step = null, list = [], current = -1, fixed = true, relaunched = false;
  // Each selected step's number of dots, in order; the current step's own count follows its list.
  let sizes = new Map();
  const state = () => {
    let from = 0, count = 0;
    for (const [id, size] of sizes) { if (id === step) from = count; count += size; }
    return { count, current: from + Math.max(current, 0), step: { from, count: sizes.get(step) } };
  };
  const send = () => { sizes.set(step, Math.max(1, list.length)); report(state()); };
  return {
    part(id) {
      // App launch's own step inside WebXR Hands' Browser step is not one of WebXR Hands' steps, and Headset VR and MR
      // begins its lane again for the lane's second saved Mode, which is the same step.
      if (id === step || !partsFor(check).some(part => part.id === id)) return;
      step = id; list = substepsFor(check, id, options); current = -1; relaunched = false; fixed = !list[0]?.lead;
      sizes = new Map(selectedParts(check, options.part).map(part => { const one = part.id ?? part; return [one, Math.max(1, one === id ? list.length : substepsFor(check, one, options).length)]; }));
      report(state());
    },
    text(text) {
      if (!list.length) return;
      if (!fixed) {
        const first = list.findIndex(entry => matches(entry, text));
        if (first < 0 || list.slice(0, first).some(entry => !entry.lead)) return;
        list = list.slice(first); fixed = true; current = 0; send();
        return;
      }
      // A question asked again stays on its substep.
      if (current >= 0 && matches(list[current], text)) { relaunched = false; return; }
      let at = -1;
      // A relaunch runs again from where it restarts: the latest substep at or before the current one that matches.
      if (relaunched) for (let k = current; k >= 0 && at < 0; k--) if (matches(list[k], text)) at = k;
      if (at < 0) at = list.findIndex((entry, k) => k > current && matches(entry, text));
      if (at < 0) return;
      relaunched = false; current = at; send();
    },
    relaunch() { relaunched = true; },
  };
}

/**
 * The panel's CheckIO for a run, with each step's questions and instructions moving its substep position before they reach
 * the panel, so one change carries both. Unchanged when the panel takes no `substeps`. `answer` and `recover` stay absent
 * when the panel has none: a runner reads their absence as an unattended run.
 */
export function followSubsteps(options, interaction) {
  if (!interaction.substeps) return interaction;
  const steps = substepTracker(options.check, options, state => interaction.substeps(state));
  return { ...interaction,
    part: id => { steps.part(id); interaction.part?.(id); },
    instruction: (text, ...detail) => { steps.text(text); interaction.instruction?.(text, ...detail); },
    ...(interaction.answer ? { answer: (question, ...detail) => { steps.text(question); return interaction.answer(question, ...detail); } } : {}),
    ...(interaction.recover ? { recover: async reason => { const again = await interaction.recover(reason); if (again) steps.relaunch(); return again; } } : {}),
  };
}
