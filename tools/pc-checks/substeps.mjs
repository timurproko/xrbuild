// The substeps of each Debug test's step: the questions it asks and the instructions it gives the person to act on, in
// order. The Debug dialog draws one dot for each. Launch waits and status lines are not substeps.
// Each list is built from the tables the step's runner loops over and matches the text the runner gives. An entry with
// `skip` may be passed over by the run (Next, a lane this Quest cannot run, an answer that ends the step); one with
// `lead` exists only when the step asks it first, so the list is fixed at the first substep reached.
import { LIVE_STEPS } from './live.mjs';
import { MODE_LANES, NATIVE_STEP } from './mode-matrix.mjs';
import { APPEARANCE, stylesOf } from './observations.mjs';
import { partsFor } from './parts.mjs';
import { INPUT_VARIANTS } from './summaries.mjs';

const say = (start, flags = {}) => ({ start, ...flags });
const skippable = start => say(start, { skip: true });
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LINKS = { cable: 'Cable', wifi: 'Wi-Fi' };
const STYLES = { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' };
const MEASURING = skippable('Answer saved. Measuring');
const BROWSER_OPEN = 'Is the newly opened app visible and drawing?';

// A Headset VR and MR lane from one saved Mode: its start, then the hold and the two live switches the lane makes when the
// Quest draws and offers switching, and Mode's question when the app drew.
const laneStart = (lane, first) => {
  const other = first === 'vr' ? 'MR' : 'VR', mode = first.toUpperCase();
  return [say(`${lane.name}: starting`), skippable(new RegExp(`^${escaped(lane.name)}( \\(starts in ${mode}\\))?: holding ${mode} for `)),
    skippable(`switching live to ${other}`), skippable(`switching live to ${mode}`)];
};
const laneOf = part => MODE_LANES.find(lane => lane.id === `${part}-xr-dev`);
// The camera recording of record, turn and tune: the recording's start, then its cue for each third (recordingCue), which a
// recorder that ends early never reaches.
const RECORDING = [say('recording the cameras for '), ...['Hold your hand still', 'Now move your hand slowly.', 'Now move your hand fast'].map(skippable)];

const LISTS = {
  inputs(part) {
    const variant = INPUT_VARIANTS[partsFor('inputs').findIndex(p => p.id === part)], start = say(`${variant.name}: starting`);
    if (variant.controllers && !variant.hands) return [start, ...stylesOf(variant).flatMap(style => [say(`${STYLES[style]}: point at a button.`), MEASURING, say(`${STYLES[style]}: how does the dot look?`)])];
    if (variant.controllers) return [start, say('Put both controllers down and raise your hands.'), MEASURING, say('Pick up one controller and touch a button with your other hand.'), MEASURING];
    return [start, say('Raise your hands, then press a controller trigger.'), MEASURING];
  },
  // A hand mesh preset asks for the Meta hands, the wrist edge and the fingers; a skeleton preset starts at its own fingers
  // question, so its list drops the two it never asks. Without the Meta hands, the comparisons are passed over.
  handlook: () => [say(APPEARANCE.metaHands, { lead: true }), say(APPEARANCE.wrist, { lead: true, skip: true }),
    say(new RegExp(`^(${escaped(APPEARANCE.fingers)}|${escaped(APPEARANCE.skeleton)})$`), { skip: true }),
    ...['left', 'right'].map(side => say(APPEARANCE.touch(side)))],
  mode(part) {
    if (part === NATIVE_STEP.id) return [say(new RegExp(`^${escaped(NATIVE_STEP.name)} \\(.*\\): starting `)), skippable(/: holding VR for /)];
    const lane = MODE_LANES.find(candidate => candidate.id === part);
    return lane.starts.flatMap(first => [...laneStart(lane, first), skippable(`${lane.name}: was the room visible in MR`)]);
  },
  eyes: part => [say(`${LINKS[part]}: starting`), ...laneStart(laneOf(part), 'vr').slice(1)],
  'webxr-hands'(part) {
    if (part === 'browser') return [say('Browser: opening the app'), say(BROWSER_OPEN), skippable('Browser: recording Hands')];
    const [, hold, toMr, toVr] = laneStart(laneOf(part), 'vr'), link = LINKS[part];
    return [say(`${link}: starting`), hold, skippable(`${link} VR: recording Hands`), toMr, skippable(`${link} MR: recording Hands`), toVr];
  },
  wake: () => [say('Take the headset off and let it fall asleep.'), say('Is the headset off your head with its screen dark?'), say('The panel confirmed a draw.'),
    skippable('Put the headset on. Does the app still draw?')],
  headset: part => part === 'wifi' ? [say('Unplug the cable, then continue.')] : [],
  launch: (part, { platform }) => platform === 'browser' ? [say(BROWSER_OPEN)] : [],
  'headset-package': part => ({ library: [say('First launch: is the app immersive')], offline: [say('Offline launch: is the app immersive')] })[part] ?? [],
  connection: part => ({
    cable: [say('Plug the Quest into this PC by USB'), say('Leave the cable in. Take the headset off'), say('Put the headset back on.'), skippable('Keep the cable in. Take the headset off for 10 seconds'), say('Unplug the USB cable from the Quest.'), say('Plug the USB cable back into the Quest.')],
    // The power-button press is asked only when Play waits long for the Quest over Wi-Fi.
    wifi: [say('This PC remembers no Quest over Wi-Fi yet.', { lead: true }), say('Unplug the USB cable, take the headset off'),
      skippable('Play is still waiting for the Quest over Wi-Fi.'), say('Put the headset on. Is the app open and drawing?')],
    // One round, then the second round a person may ask for when the first WiFi Play did not restart the Quest's ADB.
    recovery: [say('Plug the Quest in by USB and put it on.'), skippable('Recovery: WiFi Play with the cable in'), skippable('Cable is still Disconnected.'),
      skippable('This WiFi Play found ADB over Wi-Fi already on'), skippable('Recovery: WiFi Play with the cable in'), skippable('Cable is still Disconnected.')],
  })[part],
  'pointer-input': part => [say(`${partsFor('pointer-input').find(p => p.id === part).name}: starting`), ...LIVE_STEPS[part].map(step => say(step.question))],
  record: part => part === 'capture' ? RECORDING : [],
  turn: part => part === 'capture' ? RECORDING : [],
  tune: part => part === 'capture' ? RECORDING : [],
  eyewidth: part => part === 'visual' ? [say('Look at thin edges, small text and your hand at ')] : [],
};

/** The substeps of one step of a check, for the run's options (the platform decides App launch's). */
export function substepsFor(check, part, options = {}) {
  return LISTS[check]?.(part, options) ?? [];
}

/** Whether a question or instruction is this substep. */
export const matches = (entry, text) => typeof entry.start === 'string' ? text.startsWith(entry.start) : entry.start.test(text);

/**
 * Follows one run's steps through their substep lists. `report` gets `{ count, current }` (current -1 before the first
 * substep) or null for a step with no list, before the text that moved it reaches the panel.
 */
function substepTracker(check, options, report) {
  let step = null, list = [], current = -1, fixed = true, relaunched = false;
  const send = () => report(list.length ? { count: list.length, current } : null);
  return {
    part(id) {
      // App launch's own step inside WebXR Hands' Browser step is not one of WebXR Hands' steps, and Headset VR and MR
      // begins its lane again for the lane's second saved Mode, which is the same step.
      if (id === step || !partsFor(check).some(part => part.id === id)) return;
      step = id; list = substepsFor(check, id, options); current = -1; relaunched = false; fixed = !list[0]?.lead;
      report(fixed && list.length ? { count: list.length, current } : null);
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
    instruction: (text, preparation) => { steps.text(text); interaction.instruction?.(text, preparation); },
    ...(interaction.answer ? { answer: (question, choices, signal) => { steps.text(question); return interaction.answer(question, choices, signal); } } : {}),
    ...(interaction.recover ? { recover: async reason => { const again = await interaction.recover(reason); if (again) steps.relaunch(); return again; } } : {}),
  };
}
