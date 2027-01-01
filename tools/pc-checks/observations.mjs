import { observeHeadset } from './immersive.mjs';
import { dialogSettings } from './dialog-copy.mjs';
import { switchHeadsetModes } from './mode-check.mjs';

export async function askObservation({ answer, signal, log, ownedOnly }, question, choices, display) {
  if (!answer) throw new Error(`Wearer observation required: ${question}`);
  const observation = await answer(question, choices, signal, display);
  log?.record(`${question} ${ownedOnly && !choices.includes(observation) ? 'Custom observation (local only)' : observation}`);
  return observation;
}

/**
 * The page's reading after the wearer's answer: pickup, aim and a live change need a sample after it, not the last second's pose.
 * `moved()` true (the person pressed Next) ends the wait with what the page last reported.
 */
export async function nextReading(read, sleep, moved = () => false) {
  const initial = await read(); let head = initial;
  for (const until = Date.now()+3500; Date.now()<until && !moved(); ) {
    await sleep(100); head = await read();
    if (head.diagnostic && head.diagnostic !== initial.diagnostic) break;
  }
  return { hands: head.inputs?.hands ?? null, controllers: head.inputs?.controllers ?? null, tracked: head.inputs?.tracked ?? null, diagnostic: head.diagnostic !== initial.diagnostic ? head.diagnostic ?? null : null };
}

// Controllers alone are asked about once per Controller Style, each style on its own launch.
export const stylesOf = variant => variant.controllers && !variant.hands ? ['realistic','simple','off'] : [undefined];
/** The steps collectInputs numbers for one Input choice: on each launch, a measuring step after each answer, then its Stop. */
export const inputSteps = variant => stylesOf(variant).length * ((variant.controllers && variant.hands ? 2 : 1) + 1);

export async function collectInputs(run, variant, io) {
  const { step, api, sleep, ask, reading, relaunch, advance } = io;
  const rows = [];
  for (const style of stylesOf(variant)) {
    const general = { inputs: variant.inputs ?? ['hand','controller'], ...(style ? { controllerModels: style } : {}) };
    const name = style && { realistic: 'Realistic', simple: 'Simple ray', off: 'Off' }[style];
    await relaunch(() => observeHeadset(run, { general }, api, sleep, step, async (read, settings, stop) => {
      const sample = async (label) => {
        if (!stop.moved()) step('Answer saved. Measuring for a few seconds: keep your hands and controllers as you answered.');
        const row = { ...settings, label, ...await nextReading(read, sleep, stop.moved) };
        // A step the person moved on from is never a measured pass: the report names the readings it lacks.
        if (stop.moved()) row.movedOn = true;
        rows.push(row); reading(row);
      };
      if (style) {
        await ask(`${name}: point at a button. Styles switch automatically. Where is the dot?`, ['On target','Offset','No dot','Could not tell'], {question:'Point at a button: where is the dot?'});
        await sample(`${name}: aim`);
        await ask(`${name}: how does the dot look?`, ['Sharp','Blurred','No dot','Could not tell'], {question:'How does the dot look?'});
      } else if (variant.controllers) {
        await ask('Put both controllers down and raise your hands.', ['Hands raised','Could not tell']);
        await sample('Before pickup');
        await ask('Pick up one controller and touch a button with your other hand.', ['Picked up','Could not tell']);
        await sample('After pickup');
      } else {
        await ask('Raise your hands, then press a controller trigger. What worked?', ['Hands only','Controller also worked','Neither','Could not tell']);
        await sample('Hands only');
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
const COMPARE = ['Same','Different','No hands','Could not tell'];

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
          await sleep(lookSeconds * 1000);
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
    if (mesh === false) await ask(APPEARANCE.skeleton, ['Yes','No','No hands','Could not tell'], { question: APPEARANCE.skeleton, settings: shown });
    else {
      metaHands = await ask(APPEARANCE.metaHands, ['Yes','No']) === 'Yes';
      // Without the Meta hands there is nothing to compare with: the comparison is missing, not answered.
      if (metaHands) {
        await ask(APPEARANCE.wrist, COMPARE);
        await ask(APPEARANCE.fingers, COMPARE, { question: APPEARANCE.fingers, settings: shown });
      }
    }
    for (const side of ['left','right']) await ask(APPEARANCE.touch(side), ['Yes','No','Could not tell']);
    if (stop.moved() && !flagged) reading({ ...settings, mode: surveyedMode, presetName, movedOn: true });
    return { preset: presetName, mode: surveyedMode, observed: true, hands: mesh === false ? 'skeleton' : 'mesh',
      ...(mesh === false ? { notApplicable: ['Meta hands', 'Wrist edge'] } : { metaHands }), movedOn: stop.moved() };
  }, advance, `Mode: ${mode.toUpperCase()}`));
}
