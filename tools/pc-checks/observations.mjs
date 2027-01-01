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

export async function collectAppearance(run, part, presets, io, lookSeconds) {
  const { step, api, sleep, ask, reading, relaunch, advance, signal } = io;
  const mode = part.id;
  // Naming no preset keeps the copy's saved Headset Hands choice, so the run uses what the app's Headset Hands tab shows.
  return relaunch(() => observeHeadset(run, { general: { mode: 'mr', inputs: ['hand'] } }, api, sleep, step, async (read, settings, stop) => {
    // The tab's order: the app's choice, else the first listed preset, else the base default.
    const presetName = settings.preset ? presets.find(p => p.id === settings.preset)?.name ?? null : presets.find(p => p.id !== 'default')?.name ?? 'Default';
    const flagged = stop.moved();
    if (!settings.document || settings.mode !== 'mr') {
      reading({ ...settings, presetName, skipped: true, ...(flagged ? { movedOn: true } : {}) });
      return { preset: presetName, mode: settings.mode, observed: false, skipped: 'No MR session was confirmed.', movedOn: flagged };
    }
    let surveyedMode = 'mr';
    await ask('Open the Quest menu and look closely at its hands, then close it.', ['Reference seen','Reference unavailable']);
    if (mode === 'vr' && !stop.moved()) {
      const swaps = await switchHeadsetModes(run, settings.document, 'mr', 0, step, settings.lane, stop, {
        api, sleep, context: () => ({}), timed: false,
        hold: async target => {
          if (target !== 'vr') return;
          step('Look at both hands and touch a button with each hand in VR.');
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
    const choices = ['Matches reference','Different','No hands','Could not compare'];
    await ask(`In ${mode.toUpperCase()}, how do the app's fingers look next to the Quest's own hands?`, choices, {question:'Bend your fingers: do they match the headset hands?', settings:dialogSettings(['Mode',mode.toUpperCase()])});
    await ask("How does the app's wrist edge look next to the Quest's own hands?", choices);
    for (const side of ['left','right']) await ask(mode === 'vr' ? `Did a button respond to your ${side} hand in VR?` : `Does a button respond when you touch it with your ${side} hand?`, ['Responded','Did not respond','Could not tell']);
    if (stop.moved() && !flagged) reading({ ...settings, presetName, movedOn: true });
    return { preset: presetName, mode: surveyedMode, observed: true, movedOn: stop.moved() };
  }, advance, `Mode: ${mode.toUpperCase()}`));
}
