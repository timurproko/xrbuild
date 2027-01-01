import { observeHeadset } from './immersive.mjs';
import { dialogSettings } from './dialog-copy.mjs';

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

export async function collectAppearance(run, part, presets, io) {
  const { step, api, sleep, ask, reading, relaunch, advance } = io;
  const mode = part.id;
  // Naming no preset keeps the copy's saved Headset Hands choice, so the run uses what the app's Headset Hands tab shows.
  return relaunch(() => observeHeadset(run, { general: { mode, inputs: ['hand'] } }, api, sleep, step, async (read, settings, stop) => {
    // The tab's order: the app's choice, else the first listed preset, else the base default.
    const presetName = settings.preset ? presets.find(p => p.id === settings.preset)?.name ?? null : presets.find(p => p.id !== 'default')?.name ?? 'Default';
    const flagged = stop.moved();
    // MR that fell back to VR, because this browser has no mixed reality, is no reading of MR: the part is skipped and the run
    // incomplete, as the Headset VR and MR test reads the same fallback.
    const fellBack = mode === 'mr' && settings.mode === 'vr';
    reading({ ...settings, presetName, ...(flagged ? { movedOn: true } : {}), ...(fellBack ? { skipped: true } : {}) });
    if (fellBack) return { preset: presetName, mode: settings.mode, observed: false, skipped: 'MR fell back to VR.', movedOn: flagged };
    if (mode !== settings.mode) throw new Error(`The requested ${mode.toUpperCase()} appearance is unavailable in this session.`);
    // Every question waits for the app: asked before the launch, the reference left the wearer with the Quest's own hands and no app.
    // Nothing reads the run until the last answer, so the Quest menu shown over the app cannot fail the step.
    await ask('Open the Quest menu and look closely at its hands, then close it.', ['Reference seen','Reference unavailable']);
    const choices = ['Matches reference','Different','No hands','Could not compare'];
    await ask(`In ${mode.toUpperCase()}, how do the app's fingers look next to the Quest's own hands?`, choices, {question:'Bend your fingers: do they match the headset hands?', settings:dialogSettings(['Mode',mode.toUpperCase()])});
    await ask("How does the app's wrist edge look next to the Quest's own hands?", choices);
    for (const side of ['left','right']) await ask(`Does a button respond when you touch it with your ${side} hand?`, ['Responded','Did not respond','Could not tell']);
    if (stop.moved() && !flagged) reading({ ...settings, presetName, movedOn: true });
    return { preset: presetName, mode: settings.mode, observed: true, movedOn: stop.moved() };
  }, advance, `Mode: ${mode.toUpperCase()}`));
}
