import { observeHeadset } from './immersive.mjs';
import { dialogSettings } from './dialog-copy.mjs';
import { switchHeadsetModes } from './mode-check.mjs';
import { seenWhile } from './summaries.mjs';
import { countedPause } from './waits.mjs';
import { checkChoices, YES_NO, isYes } from './answers.mjs';

export async function askObservation({ answer, signal, log, ownedOnly }, question, choices, display) {
  if (!answer) throw new Error(`Wearer observation required: ${question}`);
  checkChoices(question, choices);
  const observation = await answer(question, choices, signal, display);
  log?.record(`${question} ${ownedOnly && !choices.includes(observation) ? 'Custom observation (local only)' : observation}`);
  return observation;
}

// The page reports its controller diagnostic about once a second, so reads four times as often miss none of them.
const WINDOW_READ_MS = 250;

/**
 * Asks with `question()` and reads the page from the moment it shows until its answer, the time the wearer does what it
 * asks: they answer on the PC, by when a controller is often put down again. Resolves to the answer and the reading: the
 * page's counts and its newest controller diagnostic at the answer, and `window`, what it showed at any time while the
 * question was open (seenWhile). A read that finds the app away from its measured document, as with the Quest menu open,
 * is passed over; it is thrown after the answer only when the read at the answer finds the same.
 */
export async function askWhileReading(question, read, sleep) {
  const heads = [];
  let answered = false, refused = null;
  const take = async () => {
    try { heads.push(await read()); refused = null; } catch (error) { refused = error; }
  };
  const reading = (async () => {
    try { while (!answered) { await take(); if (!answered) await sleep(WINDOW_READ_MS); } } catch { /* The run's abort ends the question too. */ }
  })();
  let answer;
  try { answer = await question(); } finally { answered = true; await reading; }
  await take();
  if (refused) throw refused;
  return { answer, ...questionReading(heads, heads[0]?.diagnostic ?? null) };
}

function questionReading(heads, before) {
  const last = heads.at(-1) ?? {};
  const fresh = heads.findLast(head => head.diagnostic && head.diagnostic !== before)?.diagnostic ?? null;
  return { hands: last.inputs?.hands ?? null, controllers: last.inputs?.controllers ?? null, tracked: last.inputs?.tracked ?? null, diagnostic: fresh, window: seenWhile(heads, before) };
}

/** A live test takes no readings after the answer. The baseline identifies cached frames and counters from before it. */
export async function askDuringReading(question, read, sleep) {
  const sample = async () => { try { return await read(); } catch { return null; } };
  const baseline = await sample(), heads = [];
  const answer = question();
  const ended = answer.then(() => false, () => false);
  while (true) {
    const head = await Promise.race([ended, sample()]);
    if (head === false) break;
    if (head) heads.push(head);
    if (!await Promise.race([ended, sleep(WINDOW_READ_MS).then(() => true, () => false)])) break;
  }
  return { answer: await answer, baseline, heads, reading: questionReading(heads, baseline?.diagnostic ?? null) };
}

// Controllers alone are asked about once per Controller Style, each style on its own launch.
export const stylesOf = variant => variant.controllers && !variant.hands ? ['realistic','simple','off'] : [undefined];
/** The steps collectInputs numbers for one Input choice: each launch's Stop. */
export const inputSteps = variant => stylesOf(variant).length;

export async function collectInputs(run, variant, io) {
  const { step, api, sleep, ask, reading, relaunch, advance } = io;
  const rows = [];
  for (const style of stylesOf(variant)) {
    const general = { inputs: variant.inputs ?? ['hand','controller'], ...(style ? { controllerModels: style } : {}) };
    const name = style && { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' }[style];
    await relaunch(() => observeHeadset(run, { general }, api, sleep, step, async (read, settings, stop) => {
      // Each answer keeps what the page showed while its question was open; only an offered answer is kept with it.
      const asked = async (question, choices, label, display) => {
        const { answer, ...seen } = await askWhileReading(() => ask(question, choices, display), read, sleep);
        // A step the person moved on from is never a measured pass: the report names the readings it lacks.
        const row = { ...settings, label, ...(choices.includes(answer) ? { answer } : {}), ...seen, ...(stop.moved() ? { movedOn: true } : {}) };
        rows.push(row); reading(row);
      };
      if (style) {
        await asked(`${name}: point at a button. Styles switch automatically. Is the dot on the button?`, YES_NO, `${name}: aim`, {question:'Point at a button: is the dot on it?'});
        await asked(`${name}: is the dot sharp?`, YES_NO, `${name}: dot look`, {question:'Is the dot sharp?'});
      } else if (variant.controllers) {
        await asked('Put down both controllers. Can you see your hands?', YES_NO, 'Before pickup');
        await asked('Hold one controller. Can your free hand press a button?', YES_NO, 'After pickup');
      } else {
        await asked('Raise your hands. Can you see them?', YES_NO, 'Hands only');
        await asked('Press a trigger. Does the app ignore it?', YES_NO, 'Trigger ignored');
      }
    }, advance, style ? `Controller Style: ${name}` : `Input: ${variant.name}`));
  }
  return rows;
}

// Hand appearance's questions. The Quest's own hands are called Meta hands throughout, and a preset that draws no hand
// mesh (skeleton or joints only) is asked only whether its bones follow the fingers: it has no skin to compare.
export const APPEARANCE = {
  metaHands: 'Open the Quest menu: do you see the Meta hands?',
  wrist: 'Wrist edge: is it the same as the Meta hands?',
  fingers: 'Bend your fingers: do they match the Meta hands?',
  skeleton: 'You should see skeleton hands: do they bend with your fingers?',
  touch: side => `Touch a button with your ${side} hand: does it respond?`,
};

/** Whether the preset draws a hand mesh: true, false, or null when the panel could not say, which asks every question. */
async function drawsMesh(run, api, presetId) {
  try {
    const { choice } = await api(run.port, 'GET', `/api/hands/postprocessing?presetId=${encodeURIComponent(presetId)}`);
    return !!choice?.selected && choice.enabled !== false;
  } catch { return null; }
}

export async function collectAppearance(run, part, presets, io, lookSeconds) {
  const { step, api, sleep, ask, reading, relaunch, advance, signal } = io;
  const mode = part.id;
  // Naming no preset keeps the copy's saved Headset Hands choice, so the run uses what the app's Headset Hands tab shows.
  return relaunch(() => observeHeadset(run, { general: { mode: 'mr', inputs: ['hand'] } }, api, sleep, step, async (read, settings, stop) => {
    // The tab's order: the app's choice, else the first listed preset, else the base default.
    const listed = presets.find(p => p.id !== 'default');
    const presetName = settings.preset ? presets.find(p => p.id === settings.preset)?.name ?? null : listed?.name ?? 'Default';
    const flagged = stop.moved();
    if (!settings.document || settings.mode !== 'mr') {
      reading({ ...settings, presetName, skipped: true, ...(flagged ? { movedOn: true } : {}) });
      return { preset: presetName, mode: settings.mode, observed: false, skipped: 'No MR session was confirmed.', movedOn: flagged };
    }
    const mesh = await drawsMesh(run, api, settings.preset ?? listed?.id ?? 'default');
    let surveyedMode = 'mr';
    if (mode === 'vr' && !stop.moved()) {
      const swaps = await switchHeadsetModes(run, settings.document, 'mr', 0, step, settings.lane, stop, {
        api, sleep, context: () => ({}), timed: false,
        hold: async target => {
          if (target !== 'vr') return;
          step(mesh === false ? 'Bend your fingers and touch a button with each hand in VR.' : 'Look at both hands and touch a button with each hand in VR.');
          await countedPause(lookSeconds, 'Switching back to MR.', sleep);
        },
      });
      if (swaps.length !== 2) {
        reading({ ...settings, presetName, movedOn: true });
        return { preset: presetName, mode, observed: false, movedOn: true };
      }
      signal?.throwIfAborted();
      surveyedMode = 'vr';
    }
    reading({ ...settings, mode: surveyedMode, presetName, ...(flagged ? { movedOn: true } : {}) });
    const shown = dialogSettings(['Mode',mode.toUpperCase()]);
    // Every question waits for the app: asked before the launch, the Meta hands left the wearer with no app to compare.
    // Nothing reads the run until the last answer, so the Quest menu shown over the app cannot fail the step.
    let metaHands = null;
    if (mesh === false) await ask(APPEARANCE.skeleton, YES_NO, { question: APPEARANCE.skeleton, settings: shown });
    else {
      metaHands = isYes(await ask(APPEARANCE.metaHands, YES_NO));
      // Without the Meta hands there is nothing to compare with: the comparison is missing, not answered.
      if (metaHands) {
        await ask(APPEARANCE.wrist, YES_NO);
        await ask(APPEARANCE.fingers, YES_NO, { question: APPEARANCE.fingers, settings: shown });
      }
    }
    for (const side of ['left','right']) await ask(APPEARANCE.touch(side), YES_NO);
    if (stop.moved() && !flagged) reading({ ...settings, mode: surveyedMode, presetName, movedOn: true });
    return { preset: presetName, mode: surveyedMode, observed: true, hands: mesh === false ? 'skeleton' : 'mesh',
      ...(mesh === false ? { notApplicable: ['Meta hands', 'Wrist edge'] } : { metaHands }), movedOn: stop.moved() };
  }, advance, `Mode: ${mode.toUpperCase()}`));
}
